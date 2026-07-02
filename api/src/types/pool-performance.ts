export interface PoolSnapshot {
  id: string;
  poolAddress: string;
  poolName: string;
  timestamp: string;
  tvl: string;
  utilizationRate: number;
  borrowApy: number;
  supplyApy: number;
  badDebt: string;
  totalDeposits: string;
  totalBorrows: string;
}

export interface AggregatedMetrics {
  poolAddress: string;
  poolName: string;
  period: '7d' | '30d' | '90d' | '1y';
  avgTvl: string;
  avgUtilizationRate: number;
  avgBorrowApy: number;
  avgSupplyApy: number;
  avgBadDebt: string;
  volatilityTvl: number;
  volatilityUtilization: number;
  volatilityBorrowApy: number;
  volatilitySupplyApy: number;
  cumulativeReturns: string;
  totalBadDebt: string;
  snapshotCount: number;
  periodStart: string;
  periodEnd: string;
}

export interface PerformanceEvent {
  id: string;
  poolAddress: string;
  poolName: string;
  type: 'liquidation' | 'bad_debt' | 'parameter_change';
  timestamp: string;
  details: Record<string, unknown>;
  severity: 'low' | 'medium' | 'high' | 'critical';
  txHash?: string;
}

export interface PoolRanking {
  poolAddress: string;
  poolName: string;
  rank: number;
  score: number;
  tvl: string;
  depositApy: number;
  borrowApy: number;
  utilizationRate: number;
  badDebtRatio: number;
  efficiency: number;
}

export interface DeFiBenchmark {
  protocol: string;
  poolName: string;
  depositApy: number;
  borrowApy: number;
  utilizationRate: number;
  tvl: string;
  source: string;
  updatedAt: string;
}

export interface PerformanceComparison {
  pool: {
    address: string;
    name: string;
    depositApy: number;
    borrowApy: number;
    utilizationRate: number;
    tvl: string;
    cumulativeReturns: string;
  };
  benchmark: DeFiBenchmark;
  apySpread: number;
  utilizationDelta: number;
}

export interface PerformanceChartData {
  cumulativeReturns: Array<{ timestamp: string; value: string }>;
  apyTrend: Array<{ timestamp: string; depositApy: number; borrowApy: number }>;
  utilizationHeatmap: Array<{
    date: string;
    hour: number;
    utilizationRate: number;
  }>;
}

export interface PoolPerformanceQuery {
  poolAddress?: string;
  period?: '7d' | '30d' | '90d' | '1y';
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string;
}

export interface PerformanceExportData {
  exportedAt: string;
  poolAddress: string;
  timeRange: string;
  snapshots: PoolSnapshot[];
  aggregatedMetrics: AggregatedMetrics[];
  events: PerformanceEvent[];
  rankings: PoolRanking[];
  comparisons: PerformanceComparison[];
}
