import { Request, Response, NextFunction } from 'express';
import {
  getPoolSnapshots,
  getAggregatedMetrics,
  getPerformanceEvents,
  getPoolRankings,
  getDeFiBenchmarks,
  getPerformanceComparisons,
  getPerformanceChartData,
  exportPerformanceData,
  captureSnapshot,
} from '../services/poolPerformance.service';

export const snapshots = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getPoolSnapshots({
      poolAddress: req.query.poolAddress as string,
      period: (req.query.period as '7d' | '30d' | '90d' | '1y') || '7d',
      from: req.query.from as string,
      to: req.query.to as string,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const aggregatedMetrics = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getAggregatedMetrics(
      req.query.poolAddress as string,
      (req.query.period as '7d' | '30d' | '90d' | '1y') || '7d'
    );
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const events = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getPerformanceEvents(
      req.query.poolAddress as string,
      req.query.limit ? Number(req.query.limit) : 50
    );
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const rankings = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getPoolRankings();
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const benchmarks = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getDeFiBenchmarks();
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const comparisons = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await getPerformanceComparisons(
      req.query.poolAddress as string
    );
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const chartData = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const poolAddress = req.query.poolAddress as string;
    if (!poolAddress) {
      res.status(400).json({ error: 'poolAddress is required' });
      return;
    }
    const data = await getPerformanceChartData(
      poolAddress,
      (req.query.period as '7d' | '30d' | '90d' | '1y') || '7d'
    );
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const exportData = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const poolAddress = (req.query.poolAddress as string) || 'all';
    const period = (req.query.period as '7d' | '30d' | '90d' | '1y') || '7d';
    const format = (req.query.format as string) || 'json';

    const data = await exportPerformanceData(poolAddress, period, format as 'json' | 'csv');

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="pool-performance-${poolAddress}-${period}.csv"`
      );
      res.status(200).send(data);
      return;
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="pool-performance-${poolAddress}-${period}.json"`
    );
    res.status(200).json(data);
  } catch (error) {
    next(error);
  }
};

export const triggerSnapshot = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const data = await captureSnapshot();
    res.status(201).json({ message: 'Snapshot captured', count: data.length });
  } catch (error) {
    next(error);
  }
};
