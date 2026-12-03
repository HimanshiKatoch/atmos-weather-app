# Atmos weather dashboard

A responsive weather dashboard built with plain HTML, CSS, and JavaScript. It uses Open-Meteo's free forecast and geocoding APIs, so no API key or dependency installation is needed.

## Live website

The public URL will be [Atmos Weather Dashboard](https://himanshikatoch.github.io/atmos-weather-app/) after GitHub Pages is enabled for this repository. In **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**, then re-run the deployment workflow.

## Run locally

From this folder, run:

```sh
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000). You can also search for a city without granting location access.

## Features

- Current conditions and local clock, sunrise/sunset, feels-like, daily high/low
- Hourly forecast and seven-day forecast with precipitation probabilities
- City autocomplete and browser geolocation
- Celsius/Fahrenheit conversion and light/dark appearance
- Persistent favourite cities using browser local storage
- Weather-responsive gradient, loading state, and network/API error messages

Weather and geocoding requests go directly from the browser to Open-Meteo. The app has no API credentials to configure or expose.
