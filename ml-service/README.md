# HGU ML service

This Flask service reads the supplied historical artifacts in `../data`. It does
not modify the source files, repeat their imputation, train a replacement model,
or expose fabricated predictions. T², SPE/Q, thresholds, candidate flags, and
top residual tags are validated against the supplied model and score CSV at
startup; requests receive the saved historical scores.

## Run locally

From the project root in the VS Code terminal:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r ml-service\requirements.txt
Set-Location ml-service
..\.venv\Scripts\python.exe -m pytest tests -q
Set-Location ..
python ml-service\run.py
```

The service listens on `http://127.0.0.1:5001`. Set `HGU_DATA_DIR` to an
alternate directory containing the same `processed` and `models` subfolders.
`ML_HOST`, `ML_PORT`, and `LOG_LEVEL` can also be set in the environment.

## Endpoints

All endpoints are under `http://127.0.0.1:5001/ml`.

| Method and path | Behavior |
| --- | --- |
| `GET /health` | Service, dataset/model loading states, and latest timestamp. Returns 503 with degraded states if required artifacts are unavailable. |
| `GET /overview` | Record/tag counts, valid readings, missing values, constants, duplicate records, candidate count/rates, coverage, and latest time. |
| `GET /tags?search=...&limit=...&offset=...` | Paginated tag statistics including dtype, current missing percentage, mean, min, max, standard deviation, and constant status. `limit` is 1–1,000. |
| `GET /tags/{tag_id}/statistics` | Statistics for one known tag, including current and source-audit missing counts. |
| `GET /tags/{tag_id}/history?start=...&end=...&limit=...&offset=...` | Historical readings with inclusive ISO-8601 bounds. A date-only `end` includes that whole day. `limit` is 1–20,000. |
| `GET /anomalies?start=...&end=...&tag_id=...&period=train\|holdout&min_t2=...&min_spe=...&sort_by=timestamp\|hotelling_t2\|spe_q_residual&sort_order=asc\|desc&limit=...&offset=...` | Paginated candidate rows, using supplied scores and residual tags. `limit` is 1–5,000. |
| `GET /model/status` | Model type, saved features, PCA components/variance, thresholds, training/holdout rates, and artifact warnings. |
| `GET /data-quality` | Current missingness, source audit summary, constant tags, duplicate record counts, and per-tag audit rows. |
| `POST /train` | Always returns 403; retraining is unavailable without an authorized admin workflow. |
| `POST /predict` | Always returns 501 until a validated supervised model and target mapping are configured. |

Error responses use `{"error":{"code":"...","message":"..."}}`; missing
artifacts also include a `resource` field. Invalid parameters return 400, an
unknown sensor tag returns 404, unavailable artifacts return 503, and unexpected
server errors return 500. Requests are logged with method, path, status, and
duration; request bodies and credentials are not logged.

The supplied anomaly file has T² and SPE/Q values, not a single aggregate
`anomaly_score`. The API returns and permits filtering/sorting by the two actual
scores rather than inventing a combined one.

### Example JSON

`GET /ml/health`

```json
{
  "service_status": "ok",
  "data_mode": "historical_replay",
  "dataset_loading_status": "loaded",
  "model_loading_status": "loaded_and_compatible",
  "latest_available_timestamp": "2026-12-20T10:00:00",
  "model_status": "compatible",
  "records": 11545,
  "sensor_tags": 273
}
```

`GET /ml/tags/GWA.48TI0509.PV/statistics`

```json
{
  "tag_id": "GWA.48TI0509.PV",
  "count": 11545,
  "minimum": 333.67,
  "maximum": 371.31,
  "mean": 344.3640173235167,
  "median": 343.43,
  "standard_deviation": 3.0803928236062412,
  "current_missing_count": 0,
  "current_missing_percentage": 0.0,
  "source_missing_count": 0,
  "source_missing_percentage": 0.0,
  "constant_candidate": false
}
```

`GET /ml/anomalies?period=holdout&limit=1`

```json
{
  "total": 1589,
  "sort_by": "timestamp",
  "sort_order": "asc",
  "score_note": "No single aggregate anomaly_score is present in the supplied artifact; T² and SPE/Q are returned and can be filtered or sorted.",
  "items": [
    {
      "timestamp": "2026-12-04T16:00:00",
      "hotelling_t2": 100.3109645890989,
      "spe_q_residual": 61.5493361491144,
      "t2_threshold": 376.2056585784573,
      "spe_threshold": 49.68461916600141,
      "period": "holdout",
      "top_contributing_tags": [
        "GWA.48TI0313.PV",
        "GWA.48FI2001B.PV",
        "GWA.48TI1401.PV"
      ],
      "candidate_status": "unreviewed_statistical_candidate"
    }
  ]
}
```

These sample values were read from the supplied historical artifacts. Candidate
tags are residual contributors reported by that artifact, not causal diagnoses.

### Postman quick check

1. Start the service with `python ml-service\run.py`.
2. Create a Postman environment variable `baseUrl` = `http://127.0.0.1:5001`.
3. Send `GET {{baseUrl}}/ml/health`, then `GET {{baseUrl}}/ml/overview`.
4. Try `GET {{baseUrl}}/ml/tags?search=GWA.48TI0509&limit=10`.
5. Try `GET {{baseUrl}}/ml/tags/GWA.48TI0509.PV/history?start=2026-10-01&end=2026-10-02&limit=100`.
6. Try `GET {{baseUrl}}/ml/anomalies?period=holdout&sort_by=hotelling_t2&sort_order=desc&limit=20`.
7. Verify `POST {{baseUrl}}/ml/predict` returns 501 and `POST {{baseUrl}}/ml/train` returns 403.

Every response describes historical replay. A statistical candidate is not a
confirmed plant fault or operator alarm. The unusually high holdout rate is a
potential drift or operating-regime change for engineering investigation.
Tag units, equipment mappings, engineering limits, and supervised target
labels were not supplied; none are inferred here.
