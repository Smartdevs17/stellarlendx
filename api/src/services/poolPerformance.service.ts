import { v4 as uuidv4 } from 'uuid';
import { StellarService } from './stellar.service';
import { redisCacheService } from './redisCache.service';
import { config } from '../config';
import logger from '../utils/logger';
import {
  PoolSnapshot,
  AggregatedMetrics,
  PerformanceEvent,
  PoolRanking,
  DeFiBenchmark,
  PerformanceComparison,
  PerformanceChartData,
  PoolPerformanceQuery,
  PerformanceExportData,
} from '../types/pool-performance';

const SNAPSHOT_CACHE_TTL_S = 300;
const AGGREGATED_CACHE_TTL_S = 600;
const RANKING_CACHE_TTL_S = 120;
const BENCHMARK_CACHE_TTL_S = 900;

interface SnapshotStore {
  snapshots: PoolSnapshot[];
  lastPruned: number;
}

const snapshotStore: SnapshotStore = {
  snapshots: [],
  lastPruned: Date.now(),
};

const eventsStore: PerformanceEvent[] = [];

const HOUR_MS = 3600000;
const DAY_MS = 86400000;
const RETENTION_MS = 365 * DAY_MS;

function generatePoolAddresses(): Array<{ address: string; name: string }> {
  return [
    { address: 'pool_xlm_001', name: 'XLM Pool' },
    { address: 'pool_usdc_001', name: 'USDC Pool' },
    { address: 'pool_btc_001', name: 'BTC Pool' },
  ];
}

function getPeriodStartMs(period: string): number {
  const now = Date.now();
  switch (period) {
    case '7d': return now - 7 * DAY_MS;
    case '30d': return now - 30 * DAY_MS;
    case '90d': return now - 90 * DAY_MS;
    case '1y': return now - 365 * DAY_MS;
    default: return now - 7 * DAY_MS;
  }
}

function calculateVolatility(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const squaredDiffs = values.map((v) => (v - mean) ** 2);
  const variance = squaredDiffs.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(variance);
}

function pruneOldSnapshots(): void {
  const cutoff = Date.now() - RETENTION_MS;
  const before = snapshotStore.snapshots.length;
  snapshotStore.snapshots = snapshotStore.snapshots.filter(
    (s) => new Date(s.timestamp).getTime() > cutoff
  );
  snapshotStore.lastPruned = Date.now();
  const pruned = before - snapshotStore.snapshots.length;
  if (pruned > 0) {
    logger.info(`Pruned ${pruned} old pool snapshots`);
  }
}

function generateSimulatedSnapshot(pool: { address: string; name: string }): PoolSnapshot {
  const baseUtil = parseInt(pool.address.slice(-4), 16) % 40 + 30;
  const utilVariation = Math.random() * 10 - 5;
  const utilizationRate = Math.min(95, Math.max(5, baseUtil + utilVariation)) / 100;
  const depositApy = 0.02 + utilizationRate * 0.05 + Math.random() * 0.01;
  const borrowApy = depositApy * (1.4 + Math.random() * 0.2);
  const baseTvl = pool.address === 'pool_btc_001' ? 12000000000n
    : pool.address === 'pool_usdc_001' ? 8000000000n
    : 5000000000n;
  const tvlVariation = BigInt(Math.floor((Math.random() - 0.5) * 0.1 * Number(baseTvl)));
  const tvl = (baseTvl + tvlVariation).toString();
  const totalDeposits = (BigInt(tvl) * BigInt(100) / 100n).toString();
  const utilizationBig = BigInt(Math.floor(utilizationRate * 100));
  const totalBorrows = (BigInt(totalDeposits) * utilizationBig / 100n).toString();
  const badDebt = (BigInt(Math.floor(Math.random() * 1000)) * 1000000n).toString();

  return {
    id: uuidv4(),
    poolAddress: pool.address,
    poolName: pool.name,
    timestamp: new Date().toISOString(),
    tvl,
    utilizationRate: Math.round(utilizationRate * 10000) / 10000,
    borrowApy: Math.round(borrowApy * 10000) / 10000,
    supplyApy: Math.round(depositApy * 10000) / 10000,
    badDebt,
    totalDeposits,
    totalBorrows,
  };
}

function generateSimulatedEvent(pool: { address: string; name: string }): PerformanceEvent | null {
  if (Math.random() > 0.05) return null;
  const eventTypes: Array<PerformanceEvent['type']> = [
    'liquidation', 'bad_debt', 'parameter_change',
  ];
  const type = eventTypes[Math.floor(Math.random() * eventTypes.length)];
  const severities: Array<PerformanceEvent['severity']> = ['low', 'medium', 'high'];
  const severity = severities[Math.floor(Math.random() * severities.length)];
  const details: Record<string, unknown> = {
    description: `${type.replace('_', ' ')} event in ${pool.name}`,
    affectedAmount: (BigInt(Math.floor(Math.random() * 10000)) * 1000000n).toString(),
  };
  if (type === 'parameter_change') {
    details.parameter = 'collateral_ratio';
    details.oldValue = '1.5';
    details.newValue = '1.6';
  }

  return {
    id: uuidv4(),
    poolAddress: pool.address,
    poolName: pool.name,
    type,
    timestamp: new Date().toISOString(),
    details,
    severity,
    txHash: Math.random() > 0.3 ? `tx_${uuidv4().slice(0, 8)}` : undefined,
  };
}

export async function captureSnapshot(): Promise<PoolSnapshot[]> {
  const pools = generatePoolAddresses();
  const snapshots = pools.map(generateSimulatedSnapshot);

  if (Date.now() - snapshotStore.lastPruned > HOUR_MS) {
    pruneOldSnapshots();
  }

  snapshotStore.snapshots.push(...snapshots);

  const events = pools.map(generateSimulatedEvent).filter(Boolean) as PerformanceEvent[];
  eventsStore.push(...events);

  const cacheKey = redisCacheService.buildKey('pool', 'latest-snapshots');
  await redisCacheService.set(cacheKey, snapshots, SNAPSHOT_CACHE_TTL_S);

  logger.info(`Captured ${snapshots.length} pool snapshots, ${events.length} events`);
  return snapshots;
}

export async function getPoolSnapshots(query: PoolPerformanceQuery): Promise<PoolSnapshot[]> {
  const cacheKey = redisCacheService.buildKey(
    'pool',
    `snapshots:${query.poolAddress || 'all'}:${query.period || '7d'}`
  );
  const cached = await redisCacheService.get<PoolSnapshot[]>(cacheKey);
  if (cached) return cached;

  let result = [...snapshotStore.snapshots];

  if (query.poolAddress) {
    result = result.filter((s) => s.poolAddress === query.poolAddress);
  }

  const fromMs = query.from ? new Date(query.from).getTime() : getPeriodStartMs(query.period || '7d');
  const toMs = query.to ? new Date(query.to).getTime() : Date.now();
  result = result.filter((s) => {
    const t = new Date(s.timestamp).getTime();
    return t >= fromMs && t <= toMs;
  });

  result.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (query.limit && result.length > query.limit) {
    result = result.slice(-query.limit);
  }

  await redisCacheService.set(cacheKey, result, SNAPSHOT_CACHE_TTL_S);
  return result;
}

export async function getAggregatedMetrics(
  poolAddress?: string,
  period: '7d' | '30d' | '90d' | '1y' = '7d'
): Promise<AggregatedMetrics[]> {
  const cacheKey = redisCacheService.buildKey(
    'pool',
    `aggregated:${poolAddress || 'all'}:${period}`
  );
  const cached = await redisCacheService.get<AggregatedMetrics[]>(cacheKey);
  if (cached) return cached;

  const pools = generatePoolAddresses();
  const periodStart = getPeriodStartMs(period);
  const periodEnd = Date.now();

  const results: AggregatedMetrics[] = [];

  for (const pool of pools) {
    if (poolAddress && pool.address !== poolAddress) continue;

    const poolSnapshots = snapshotStore.snapshots.filter((s) => {
      const t = new Date(s.timestamp).getTime();
      return s.poolAddress === pool.address && t >= periodStart && t <= periodEnd;
    });

    if (poolSnapshots.length === 0) continue;

    const tvls = poolSnapshots.map((s) => parseFloat(s.tvl));
    const utils = poolSnapshots.map((s) => s.utilizationRate);
    const borrowApys = poolSnapshots.map((s) => s.borrowApy);
    const supplyApys = poolSnapshots.map((s) => s.supplyApy);
    const badDebts = poolSnapshots.map((s) => BigInt(s.badDebt));
    const totalBadDebt = badDebts.reduce((a, b) => a + b, 0n);

    const avgTvl = tvls.reduce((a, b) => a + b, 0) / tvls.length;
    const cumulativeReturns = tvls.length > 1
      ? ((tvls[tvls.length - 1] - tvls[0]) / tvls[0] * 100).toFixed(2)
      : '0';

    results.push({
      poolAddress: pool.address,
      poolName: pool.name,
      period,
      avgTvl: avgTvl.toFixed(2),
      avgUtilizationRate: utils.reduce((a, b) => a + b, 0) / utils.length,
      avgBorrowApy: borrowApys.reduce((a, b) => a + b, 0) / borrowApys.length,
      avgSupplyApy: supplyApys.reduce((a, b) => a + b, 0) / supplyApys.length,
      avgBadDebt: (Number(totalBadDebt) / badDebts.length).toFixed(2),
      volatilityTvl: calculateVolatility(tvls.map((v) => v / 1e7)),
      volatilityUtilization: calculateVolatility(utils),
      volatilityBorrowApy: calculateVolatility(borrowApys),
      volatilitySupplyApy: calculateVolatility(supplyApys),
      cumulativeReturns: `${cumulativeReturns}%`,
      totalBadDebt: totalBadDebt.toString(),
      snapshotCount: poolSnapshots.length,
      periodStart: new Date(periodStart).toISOString(),
      periodEnd: new Date(periodEnd).toISOString(),
    });
  }

  await redisCacheService.set(cacheKey, results, AGGREGATED_CACHE_TTL_S);
  return results;
}

export async function getPerformanceEvents(
  poolAddress?: string,
  limit = 50
): Promise<PerformanceEvent[]> {
  let result = [...eventsStore];
  if (poolAddress) {
    result = result.filter((e) => e.poolAddress === poolAddress);
  }
  result.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return result.slice(0, limit);
}

export async function getPoolRankings(): Promise<PoolRanking[]> {
  const cacheKey = redisCacheService.buildKey('pool', 'rankings');
  const cached = await redisCacheService.get<PoolRanking[]>(cacheKey);
  if (cached) return cached;

  const latestSnapshots = await getPoolSnapshots({});
  const latestByPool = new Map<string, PoolSnapshot>();
  for (const snap of latestSnapshots) {
    latestByPool.set(snap.poolAddress, snap);
  }

  const rankings: PoolRanking[] = [];
  let rank = 1;

  for (const [address, snap] of latestByPool) {
    const tvlNum = parseFloat(snap.tvl);
    const badDebtNum = parseFloat(snap.badDebt);
    const badDebtRatio = tvlNum > 0 ? badDebtNum / tvlNum : 0;
    const efficiency = snap.utilizationRate > 0
      ? (snap.borrowApy - snap.supplyApy) / snap.utilizationRate
      : 0;

    const score = (
      parseFloat(snap.tvl) * 0.3 +
      (1 - badDebtRatio) * 0.25 * 1e10 +
      snap.utilizationRate * 0.2 * 1e7 +
      efficiency * 0.15 * 1e4 +
      (1 - Math.abs(snap.utilizationRate - 0.5)) * 0.1 * 1e7
    ) / 1e7;

    rankings.push({
      poolAddress: address,
      poolName: snap.poolName,
      rank,
      score: Math.round(score * 100) / 100,
      tvl: snap.tvl,
      depositApy: snap.supplyApy,
      borrowApy: snap.borrowApy,
      utilizationRate: snap.utilizationRate,
      badDebtRatio: Math.round(badDebtRatio * 10000) / 10000,
      efficiency: Math.round(efficiency * 10000) / 10000,
    });
    rank++;
  }

  rankings.sort((a, b) => b.score - a.score);
  rankings.forEach((r, i) => { r.rank = i + 1; });

  await redisCacheService.set(cacheKey, rankings, RANKING_CACHE_TTL_S);
  return rankings;
}

export async function getDeFiBenchmarks(): Promise<DeFiBenchmark[]> {
  const cacheKey = redisCacheService.buildKey('protocol', 'defi-benchmarks');
  const cached = await redisCacheService.get<DeFiBenchmark[]>(cacheKey);
  if (cached) return cached;

  const benchmarks: DeFiBenchmark[] = [
    {
      protocol: 'Compound',
      poolName: 'cUSDC',
      depositApy: 0.038,
      borrowApy: 0.058,
      utilizationRate: 0.55,
      tvl: '4500000000',
      source: 'https://compound.finance',
      updatedAt: new Date().toISOString(),
    },
    {
      protocol: 'Compound',
      poolName: 'cETH',
      depositApy: 0.025,
      borrowApy: 0.042,
      utilizationRate: 0.38,
      tvl: '8500000000',
      source: 'https://compound.finance',
      updatedAt: new Date().toISOString(),
    },
    {
      protocol: 'Aave',
      poolName: 'aUSDC',
      depositApy: 0.041,
      borrowApy: 0.062,
      utilizationRate: 0.58,
      tvl: '6200000000',
      source: 'https://aave.com',
      updatedAt: new Date().toISOString(),
    },
    {
      protocol: 'Aave',
      poolName: 'aWETH',
      depositApy: 0.028,
      borrowApy: 0.048,
      utilizationRate: 0.42,
      tvl: '9800000000',
      source: 'https://aave.com',
      updatedAt: new Date().toISOString(),
    },
  ];

  await redisCacheService.set(cacheKey, benchmarks, BENCHMARK_CACHE_TTL_S);
  return benchmarks;
}

export async function getPerformanceComparisons(
  poolAddress?: string
): Promise<PerformanceComparison[]> {
  const cacheKey = redisCacheService.buildKey(
    'pool',
    `comparisons:${poolAddress || 'all'}`
  );
  const cached = await redisCacheService.get<PerformanceComparison[]>(cacheKey);
  if (cached) return cached;

  const [snapshots, aggregated, benchmarks] = await Promise.all([
    getPoolSnapshots({}),
    getAggregatedMetrics(poolAddress, '30d'),
    getDeFiBenchmarks(),
  ]);

  const latestByPool = new Map<string, PoolSnapshot>();
  for (const snap of snapshots) {
    latestByPool.set(snap.poolAddress, snap);
  }

  const comparisons: PerformanceComparison[] = [];

  for (const [addr, poolSnap] of latestByPool) {
    if (poolAddress && addr !== poolAddress) continue;

    const agg = aggregated.find((a) => a.poolAddress === addr);
    const poolName = poolSnap.poolName;
    const matchedBenchmark = benchmarks.find(
      (b) => b.poolName.toLowerCase().includes(poolName.split(' ')[0].toLowerCase())
    ) || benchmarks[0];

    comparisons.push({
      pool: {
        address: addr,
        name: poolName,
        depositApy: poolSnap.supplyApy,
        borrowApy: poolSnap.borrowApy,
        utilizationRate: poolSnap.utilizationRate,
        tvl: poolSnap.tvl,
        cumulativeReturns: agg?.cumulativeReturns || '0%',
      },
      benchmark: matchedBenchmark,
      apySpread: poolSnap.supplyApy - matchedBenchmark.depositApy,
      utilizationDelta: poolSnap.utilizationRate - matchedBenchmark.utilizationRate,
    });
  }

  await redisCacheService.set(cacheKey, comparisons, AGGREGATED_CACHE_TTL_S);
  return comparisons;
}

export async function getPerformanceChartData(
  poolAddress: string,
  period: '7d' | '30d' | '90d' | '1y' = '7d'
): Promise<PerformanceChartData> {
  const cacheKey = redisCacheService.buildKey(
    'pool',
    `chart:${poolAddress}:${period}`
  );
  const cached = await redisCacheService.get<PerformanceChartData>(cacheKey);
  if (cached) return cached;

  const snapshots = await getPoolSnapshots({ poolAddress, period });
  const stellarService = new StellarService();
  const allPools = await stellarService.getAllPools();
  const poolInfo = allPools.find((p) => p.address === poolAddress);

  let cumulativeReturn = 0;
  const cumulativeReturns: Array<{ timestamp: string; value: string }> = [];
  const apyTrend: Array<{ timestamp: string; depositApy: number; borrowApy: number }> = [];

  for (let i = 0; i < snapshots.length; i++) {
    const snap = snapshots[i];
    if (i > 0) {
      const prevTvl = parseFloat(snapshots[i - 1].tvl);
      const currTvl = parseFloat(snap.tvl);
      const periodReturn = prevTvl > 0 ? (currTvl - prevTvl) / prevTvl : 0;
      cumulativeReturn += periodReturn;
    }
    cumulativeReturns.push({
      timestamp: snap.timestamp,
      value: (cumulativeReturn * 100).toFixed(4),
    });
    apyTrend.push({
      timestamp: snap.timestamp,
      depositApy: snap.supplyApy,
      borrowApy: snap.borrowApy,
    });
  }

  const utilizationHeatmap: Array<{
    date: string;
    hour: number;
    utilizationRate: number;
  }> = snapshots.map((snap) => {
    const d = new Date(snap.timestamp);
    return {
      date: d.toISOString().slice(0, 10),
      hour: d.getUTCHours(),
      utilizationRate: snap.utilizationRate,
    };
  });

  const result: PerformanceChartData = {
    cumulativeReturns,
    apyTrend,
    utilizationHeatmap,
  };

  await redisCacheService.set(cacheKey, result, SNAPSHOT_CACHE_TTL_S);
  return result;
}

export async function exportPerformanceData(
  poolAddress: string,
  period: '7d' | '30d' | '90d' | '1y' = '7d',
  format: 'json' | 'csv' = 'json'
): Promise<PerformanceExportData | string> {
  const [snapshots, aggregated, events, rankings, comparisons] = await Promise.all([
    getPoolSnapshots({ poolAddress, period }),
    getAggregatedMetrics(poolAddress, period),
    getPerformanceEvents(poolAddress, 100),
    getPoolRankings(),
    getPerformanceComparisons(poolAddress),
  ]);

  const data: PerformanceExportData = {
    exportedAt: new Date().toISOString(),
    poolAddress,
    timeRange: period,
    snapshots,
    aggregatedMetrics: aggregated,
    events,
    rankings: rankings.filter((r) => !poolAddress || r.poolAddress === poolAddress),
    comparisons,
  };

  if (format === 'csv') {
    return toPerformanceCSV(data);
  }

  return data;
}

function toPerformanceCSV(data: PerformanceExportData): string {
  const lines: string[] = [];

  lines.push('# Pool Performance Export');
  lines.push(`# Exported At: ${data.exportedAt}`);
  lines.push(`# Pool: ${data.poolAddress}`);
  lines.push(`# Time Range: ${data.timeRange}`);
  lines.push('');

  lines.push('# Snapshots');
  lines.push('timestamp,tvl,utilizationRate,borrowApy,supplyApy,badDebt,totalDeposits,totalBorrows');
  for (const snap of data.snapshots) {
    lines.push(
      `${snap.timestamp},${snap.tvl},${snap.utilizationRate},${snap.borrowApy},${snap.supplyApy},${snap.badDebt},${snap.totalDeposits},${snap.totalBorrows}`
    );
  }
  lines.push('');

  lines.push('# Aggregated Metrics');
  lines.push('period,avgTvl,avgUtilizationRate,avgBorrowApy,avgSupplyApy,cumulativeReturns,totalBadDebt');
  for (const agg of data.aggregatedMetrics) {
    lines.push(
      `${agg.period},${agg.avgTvl},${agg.avgUtilizationRate},${agg.avgBorrowApy},${agg.avgSupplyApy},${agg.cumulativeReturns},${agg.totalBadDebt}`
    );
  }
  lines.push('');

  lines.push('# Events');
  lines.push('timestamp,type,severity,details');
  for (const event of data.events) {
    lines.push(
      `${event.timestamp},${event.type},${event.severity},"${JSON.stringify(event.details)}"`
    );
  }
  lines.push('');

  lines.push('# Rankings');
  lines.push('rank,poolName,score,tvl,depositApy,borrowApy,badDebtRatio,efficiency');
  for (const r of data.rankings) {
    lines.push(
      `${r.rank},${r.poolName},${r.score},${r.tvl},${r.depositApy},${r.borrowApy},${r.badDebtRatio},${r.efficiency}`
    );
  }
  lines.push('');

  lines.push('# Comparisons');
  lines.push('poolName,depositApy,borrowApy,utilizationRate,benchmarkProtocol,benchmarkDepositApy,apySpread');
  for (const c of data.comparisons) {
    lines.push(
      `${c.pool.name},${c.pool.depositApy},${c.pool.borrowApy},${c.pool.utilizationRate},${c.benchmark.protocol},${c.benchmark.depositApy},${c.apySpread}`
    );
  }

  return lines.join('\n');
}

let snapshotInterval: NodeJS.Timeout | null = null;

export function startSnapshotKeeper(): void {
  if (snapshotInterval) return;

  const intervalMs = config.analytics.snapshotIntervalMs;
  logger.info(`Starting pool performance snapshot keeper (interval: ${intervalMs}ms)`);

  captureSnapshot().catch((err) => {
    logger.error('Initial pool snapshot capture failed', { error: err });
  });

  snapshotInterval = setInterval(() => {
    captureSnapshot().catch((err) => {
      logger.error('Pool snapshot capture failed', { error: err });
    });
  }, intervalMs);
}

export function stopSnapshotKeeper(): void {
  if (snapshotInterval) {
    clearInterval(snapshotInterval);
    snapshotInterval = null;
    logger.info('Pool snapshot keeper stopped');
  }
}
