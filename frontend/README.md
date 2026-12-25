# HGU Monitoring Dashboard

Responsive React/Vite dashboard for the supplied historical refinery dataset.
The browser communicates only with the authenticated Express gateway; Express
proxies monitoring reads to Flask. Readings, sensor tag IDs, and anomaly
candidates come from the supplied historical files. This is not a live
historian connection or a plant alarm system.

## Run

Start Flask and Express as described in the project-root and
[gateway setup guide](../express-server/README.md). In a separate terminal:

```powershell
Set-Location frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Vite opens at `http://localhost:5173`. The default API URL is
`http://localhost:3000/api`; `VITE_API_BASE_URL` is the Express origin
(`http://localhost:3000`) and `/api` is appended by the centralized client.
Override it in `frontend/.env` if Express uses another origin. The gateway
must allow the frontend origin in its `CORS_ORIGINS` setting.

Users can sign in with a portal account or register a Viewer account from the
login screen. The JWT is kept in browser `sessionStorage` and sent only to
Express. Dashboard data is refreshed with the Refresh button.

## Dashboard data and limitations

The initial configurable tag cards use these non-constant tag IDs verified
against the live `/ml/tags` response from the supplied dataset:

- `GWA.48TI0509.PV`
- `GWA.48TI0508.PV`
- `GWA.48TI0304.PV`
- `GWA.48TI0101.PV`

They are shown by their source tag IDs only. Their engineering meanings, units,
and alarm limits were not provided, so the UI does not assign labels, units,
or Normal/Warning/Abnormal statuses. Edit
`src/config/dashboard-config.js` to change this sample selection; the UI
filters defaults against tags returned by Express and falls back to available
non-constant tags.

The anomaly section displays the candidate count, actual T² and SPE/Q values,
timestamp, contributing tags, and the supplied candidate status. It does not
invent severity or combine the scores into an aggregate. Candidates are not
confirmed faults.

The overview request is used as the gateway/dataset connectivity check because
the current Express API has no separate health proxy endpoint. React does not
call Flask directly.

## Build

```powershell
npm run build
npm run lint
npm run preview
```
