import { Router } from 'express';
import * as poolPerformanceController from '../controllers/poolPerformance.controller';

const router: Router = Router();

/**
 * @openapi
 * /pool-performance/snapshots:
 *   get:
 *     summary: Pool performance snapshots
 *     description: Returns historical performance snapshots for lending pools.
 *     tags:
 *       - Pool Performance
 *     parameters:
 *       - in: query
 *         name: poolAddress
 *         schema:
 *           type: string
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [7d, 30d, 90d, 1y]
 *           default: 7d
 *       - in: query
 *         name: from
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: to
 *         schema:
 *           type: string
 *           format: date-time
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 100
 */
router.get('/snapshots', poolPerformanceController.snapshots);

/**
 * @openapi
 * /pool-performance/aggregated:
 *   get:
 *     summary: Aggregated performance metrics
 *     description: Returns aggregated metrics (averages, volatility) over configurable periods.
 *     tags:
 *       - Pool Performance
 *     parameters:
 *       - in: query
 *         name: poolAddress
 *         schema:
 *           type: string
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [7d, 30d, 90d, 1y]
 *           default: 7d
 */
router.get('/aggregated', poolPerformanceController.aggregatedMetrics);

/**
 * @openapi
 * /pool-performance/events:
 *   get:
 *     summary: Performance events
 *     description: Returns liquidation, bad debt, and parameter change events.
 *     tags:
 *       - Pool Performance
 *     parameters:
 *       - in: query
 *         name: poolAddress
 *         schema:
 *           type: string
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 50
 */
router.get('/events', poolPerformanceController.events);

/**
 * @openapi
 * /pool-performance/rankings:
 *   get:
 *     summary: Pool performance rankings
 *     description: Returns ranked comparison of pools by performance score.
 *     tags:
 *       - Pool Performance
 */
router.get('/rankings', poolPerformanceController.rankings);

/**
 * @openapi
 * /pool-performance/benchmarks:
 *   get:
 *     summary: DeFi lending benchmarks
 *     description: Returns benchmark rates from Compound and Aave for comparison.
 *     tags:
 *       - Pool Performance
 */
router.get('/benchmarks', poolPerformanceController.benchmarks);

/**
 * @openapi
 * /pool-performance/comparisons:
 *   get:
 *     summary: Performance comparison with benchmarks
 *     description: Compares pool performance against DeFi benchmarks.
 *     tags:
 *       - Pool Performance
 *     parameters:
 *       - in: query
 *         name: poolAddress
 *         schema:
 *           type: string
 */
router.get('/comparisons', poolPerformanceController.comparisons);

/**
 * @openapi
 * /pool-performance/chart:
 *   get:
 *     summary: Performance chart data
 *     description: Returns cumulative returns, APY trend, and utilization heatmap data.
 *     tags:
 *       - Pool Performance
 *     parameters:
 *       - in: query
 *         name: poolAddress
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [7d, 30d, 90d, 1y]
 *           default: 7d
 */
router.get('/chart', poolPerformanceController.chartData);

/**
 * @openapi
 * /pool-performance/export:
 *   get:
 *     summary: Export performance data
 *     description: Export pool performance data as JSON or CSV.
 *     tags:
 *       - Pool Performance
 *     parameters:
 *       - in: query
 *         name: poolAddress
 *         schema:
 *           type: string
 *           default: all
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [7d, 30d, 90d, 1y]
 *           default: 7d
 *       - in: query
 *         name: format
 *         schema:
 *           type: string
 *           enum: [json, csv]
 *           default: json
 */
router.get('/export', poolPerformanceController.exportData);

/**
 * @openapi
 * /pool-performance/snapshot:
 *   post:
 *     summary: Trigger manual snapshot
 *     description: Forces an immediate performance snapshot for all pools.
 *     tags:
 *       - Pool Performance
 */
router.post('/snapshot', poolPerformanceController.triggerSnapshot);

export default router;
