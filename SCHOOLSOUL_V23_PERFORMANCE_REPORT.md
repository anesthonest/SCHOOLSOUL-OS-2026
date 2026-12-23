# SchoolSoul OS — V23.0 Performance Report
**Environment:** Isolated local **PostgreSQL 19.0 (PGlite 0.6.4, WASM)** inside single Node.js container (`5` students per institution).  
**Important:** Measurements represent **local single-process WASM PostgreSQL** — not a remote managed multi-host PostgreSQL cluster.

| Institutions | Students | Bulk Insert | Indexed Select (RTT) | Execution Plan | Status |
|---:|---:|---:|---:|---|---|
| `100` | `500` | `16.43 ms` | `2.55 ms` | `Index Scan using idx_ss_students_school_class` | **Measured (Local PostgreSQL)** |
| `1,000` | `5,000` | `115.06 ms` | `2.57 ms` | `Index Scan using idx_ss_students_school_class` | **Measured (Local PostgreSQL)** |
| `10,000` | `50,000` | — | — | Not directly benchmarked | **NOT TESTED (requires dedicated managed PostgreSQL)** |

*Prior standalone V23 run recorded `100: 17.47 ms insert / 5.92 ms RTT` (`0.252–0.317 ms` DB execution) and `1,000: 122.92 ms insert / 3.00 ms RTT` (`0.214–0.253 ms` DB execution), heap `54.2–60.0 MB`.*

## Observations
- Composite index `idx_ss_students_school_class (school_id, class_grade, status)` keeps tenant-scoped lookup latency flat (`~2.5–3.0 ms` RTT) between `100` and `1,000` institutions.
- Production network latency, concurrent connection-pool saturation, disk I/O contention, and `10,000+` institution scaling **must** be re-benchmarked against the target managed PostgreSQL instance before cutover.
