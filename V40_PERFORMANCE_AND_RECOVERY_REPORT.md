# SchoolSoul OS V40.0 — Performance & Recovery Report

**Developer:** VINEXSAH TECHNOLOGIES  
**Environment:** Local Node.js + isolated synthetic datasets *(live DB & protected institutions NEVER used for load testing)*

## Measured Timings
| Benchmark | Result |
| --- | --- |
| Live `/api/health` latency (3 consecutive probes) | `2.2 ms`, `2.5 ms`, `2.5 ms` (`HTTP 200`) |
| Synthetic **10,500-student** ingestion (3 tenants) | `20 ms` (`50/50` duplicate submissions rejected) |
| Synthetic 10,500-student tenant-scoped scan | `3 ms` (`3,500` exact tenant matches) |
| 100 concurrent optimistic updates | `1 ms` |
| Isolated AES-256-GCM backup/restore drill (`V35-03`) | `469 ms` (wrong-key rejected, protected intact) |

- **Limitation:** External managed PostgreSQL 16 connection pool (`max: 20`) and network-latency benchmarks remain pending staging provisioning.
