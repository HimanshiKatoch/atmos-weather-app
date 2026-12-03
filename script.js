'use strict';

const API_BASE = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_BASE = 'https://geocoding-api.open-meteo.com/v1/search';
const STORAGE_KEYS = { favorites: 'atmos:favorites', unit: 'atmos:unit', theme: 'atmos:theme' };
const WEATHER = {
  0: ['Clear sky', '☀️', 'clear'], 1: ['Mainly clear', '🌤️', 'clear'], 2: ['Partly cloudy', '⛅', 'cloudy'], 3: ['Overcast', '☁️', 'cloudy'],
  45: ['Fog', '🌫️', 'cloudy'], 48: ['Rime fog', '🌫️', 'cloudy'],
  51: ['Light drizzle', '🌦️', 'rain'], 53: ['Drizzle', '🌦️', 'rain'], 55: ['Heavy drizzle', '🌧️', 'rain'],
  56: ['Freezing drizzle', '🌧️', 'rain'], 57: ['Freezing drizzle', '🌧️', 'rain'],
  61: ['Light rain', '🌦️', 'rain'], 63: ['Rain', '🌧️', 'rain'], 65: ['Heavy rain', '🌧️', 'rain'],
  66: ['Freezing rain', '🌧️', 'rain'], 67: ['Heavy freezing rain', '🌧️', 'rain'],
  71: ['Light snow', '🌨️', 'snow'], 73: ['Snow', '❄️', 'snow'], 75: ['Heavy snow', '❄️', 'snow'], 77: ['Snow grains', '🌨️', 'snow'],
  80: ['Light showers', '🌦️', 'rain'], 81: ['Rain showers', '🌧️', 'rain'], 82: ['Heavy showers', '🌧️', 'rain'],
  85: ['Snow showers', '🌨️', 'snow'], 86: ['Heavy snow showers', '❄️', 'snow'],
  95: ['Thunderstorm', '⛈️', 'storm'], 96: ['Thunderstorm', '⛈️', 'storm'], 99: ['Heavy thunderstorm', '⛈️', 'storm']
};

const state = {
  location: null,
  weather: null,
  unit: loadSetting(STORAGE_KEYS.unit, 'c'),
  theme: loadSetting(STORAGE_KEYS.theme, 'dark'),
  favorites: loadFavorites(),
  suggestions: [],
  suggestionQuery: '',
  activeSuggestion: -1,
  requestId: 0,
  clockTimer: null
};

const elements = {
  dashboard: document.querySelector('#dashboard'),
  cityName: document.querySelector('#city-name'),
  localTime: document.querySelector('#local-time'),
  temperature: document.querySelector('#temperature'),
  condition: document.querySelector('#condition'),
  icon: document.querySelector('#weather-icon'),
  feelsLike: document.querySelector('#feels-like'),
  low: document.querySelector('#temp-low'),
  high: document.querySelector('#temp-high'),
  sunrise: document.querySelector('#sunrise'),
  sunset: document.querySelector('#sunset'),
  updated: document.querySelector('#last-updated'),
  humidity: document.querySelector('#humidity'),
  wind: document.querySelector('#wind'),
  windDirection: document.querySelector('#wind-direction'),
  pressure: document.querySelector('#pressure'),
  visibility: document.querySelector('#visibility'),
  uvIndex: document.querySelector('#uv-index'),
  uvNote: document.querySelector('#uv-note'),
  precipitation: document.querySelector('#precipitation'),
  hourly: document.querySelector('#hourly-forecast'),
  weekly: document.querySelector('#weekly-forecast'),
  search: document.querySelector('#city-search'),
  suggestions: document.querySelector('#suggestions'),
  status: document.querySelector('#status-banner'),
  offline: document.querySelector('#offline-banner'),
  favoriteButton: document.querySelector('#favorite-button'),
  favorites: document.querySelector('#favorites-list'),
  favoritesEmpty: document.querySelector('#favorites-empty'),
  favoriteCount: document.querySelector('#favorite-count'),
  unitButton: document.querySelector('#unit-button'),
  themeButton: document.querySelector('#theme-button')
};

function loadSetting(key, fallback) {
  try { return localStorage.getItem(key) || fallback; }
  catch { return fallback; }
}

function loadFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.favorites) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch {
    return [];
  }
}

function persist(key, value) {
  try { localStorage.setItem(key, value); }
  catch { showStatus('Your browser could not save this preference.'); }
}

function weatherDetails(code) {
  return WEATHER[code] || ['Unknown conditions', '🌡️', 'cloudy'];
}

function temperature(value) {
  const celsius = Number(value);
  if (!Number.isFinite(celsius)) return '—';
  return Math.round(state.unit === 'f' ? celsius * 9 / 5 + 32 : celsius);
}

function formatTime(dateString, timeZone, options = {}) {
  const hasTimeZoneOffset = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(dateString);
  const date = new Date(hasTimeZoneOffset ? dateString : `${dateString}Z`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { timeZone: hasTimeZoneOffset ? timeZone : 'UTC', hour: 'numeric', minute: '2-digit', ...options }).format(date);
}

function formatDate(dateString, timeZone, options) {
  const date = new Date(`${dateString}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(undefined, { timeZone, ...options }).format(date);
}

function formatLocation(place) {
  return [place.name, place.admin1, place.country].filter((part, index, list) => part && list.indexOf(part) === index).join(', ');
}

function showStatus(message) {
  elements.status.textContent = message;
  elements.status.hidden = false;
}

function clearStatus() {
  elements.status.hidden = true;
  elements.status.textContent = '';
}

function setLoading(loading) {
  elements.dashboard.setAttribute('aria-busy', String(loading));
  document.body.classList.toggle('is-loading', loading);
}

async function fetchJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    if (!navigator.onLine) throw new Error('You appear to be offline. Check your connection and try again.');
    throw new Error('Could not reach the weather service. Please try again in a moment.');
  }
  if (!response.ok) {
    if (response.status === 404) throw new Error('We couldn’t find that city. Try another spelling or nearby city.');
    throw new Error(`Weather service error (${response.status}). Please try again shortly.`);
  }
  const data = await response.json();
  if (data.error) throw new Error(data.reason || 'The weather service could not complete your request.');
  return data;
}

async function loadWeather(place) {
  const thisRequest = ++state.requestId;
  state.location = place;
  setLoading(true);
  clearStatus();
  elements.cityName.textContent = place.name;
  try {
    const params = new URLSearchParams({
      latitude: place.latitude,
      longitude: place.longitude,
      current: 'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m',
      hourly: 'temperature_2m,precipitation_probability,weather_code,visibility',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max',
      forecast_days: '7',
      timezone: 'auto',
      wind_speed_unit: 'kmh'
    });
    const data = await fetchJson(`${API_BASE}?${params}`);
    if (thisRequest !== state.requestId) return;
    state.weather = data;
    renderWeather(data);
    elements.updated.textContent = formatTime(new Date().toISOString(), data.timezone);
    elements.search.value = '';
    document.body.dataset.weather = backgroundType(data.current.weather_code, data.current.is_day);
    state.clockTimer = state.clockTimer || window.setInterval(updateLocalClock, 30_000);
    renderFavorites();
  } catch (error) {
    if (thisRequest === state.requestId) {
      showStatus(error instanceof Error ? error.message : 'Something went wrong while loading the weather.');
      elements.condition.textContent = 'Weather unavailable';
    }
  } finally {
    if (thisRequest === state.requestId) setLoading(false);
  }
}

function backgroundType(code, isDay) {
  const type = weatherDetails(code)[2];
  if (type === 'clear') return isDay ? 'clear-day' : 'clear-night';
  return type;
}

function renderWeather(data) {
  const current = data.current;
  const today = data.daily;
  const currentDetails = weatherDetails(current.weather_code);
  const dayIndex = Math.max(0, today.time.indexOf(current.time.slice(0, 10)));
  const unitSymbol = state.unit === 'c' ? '°' : '°';
  elements.cityName.textContent = formatLocation(state.location);
  elements.condition.textContent = currentDetails[0];
  elements.icon.textContent = currentDetails[1];
  elements.icon.setAttribute('aria-label', currentDetails[0]);
  elements.temperature.innerHTML = `${temperature(current.temperature_2m)}<span>${unitSymbol}</span>`;
  elements.feelsLike.textContent = `${temperature(current.apparent_temperature)}°`;
  elements.low.textContent = `${temperature(today.temperature_2m_min[dayIndex])}°`;
  elements.high.textContent = `${temperature(today.temperature_2m_max[dayIndex])}°`;
  elements.sunrise.textContent = formatTime(today.sunrise[dayIndex], data.timezone);
  elements.sunset.textContent = formatTime(today.sunset[dayIndex], data.timezone);
  elements.humidity.textContent = `${Math.round(current.relative_humidity_2m)}%`;
  elements.wind.textContent = `${Math.round(current.wind_speed_10m)} km/h`;
  elements.windDirection.textContent = `${directionName(current.wind_direction_10m)} wind`;
  elements.pressure.textContent = `${Math.round(current.pressure_msl)} hPa`;
  elements.visibility.textContent = formatVisibility(data, current.time);
  const uv = today.uv_index_max[dayIndex];
  elements.uvIndex.textContent = Number.isFinite(uv) ? `${Math.round(uv * 10) / 10}` : '—';
  elements.uvNote.textContent = uvLabel(uv);
  const hourIndex = Math.max(0, data.hourly.time.findIndex(time => time >= current.time));
  const chance = data.hourly.precipitation_probability[hourIndex];
  elements.precipitation.textContent = Number.isFinite(chance) ? `${chance}%` : '—';
  updateLocalClock();
  renderHourly(data, hourIndex);
  renderWeekly(data);
  updateFavoriteButton();
}

function directionName(degrees) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round((Number(degrees) % 360) / 45) % 8];
}

function formatVisibility(data, time) {
  const index = data.hourly.time.findIndex(value => value >= time);
  const metres = index >= 0 ? data.hourly.visibility[index] : null;
  if (!Number.isFinite(metres)) return '—';
  const km = metres / 1000;
  return `${state.unit === 'f' ? (km * .621371).toFixed(1) : km.toFixed(1)} ${state.unit === 'f' ? 'mi' : 'km'}`;
}

function uvLabel(value) {
  if (!Number.isFinite(value)) return 'Today’s peak';
  if (value < 3) return 'Low · today’s peak';
  if (value < 6) return 'Moderate · today’s peak';
  if (value < 8) return 'High · today’s peak';
  if (value < 11) return 'Very high · today’s peak';
  return 'Extreme · today’s peak';
}

function updateLocalClock() {
  if (!state.weather) return;
  const { timezone } = state.weather;
  elements.localTime.textContent = new Intl.DateTimeFormat(undefined, {
    timeZone: timezone, weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'
  }).format(new Date());
}

function renderHourly(data, startIndex) {
  const end = Math.min(startIndex + 24, data.hourly.time.length);
  const items = [];
  for (let i = startIndex; i < end; i += 1) {
    const details = weatherDetails(data.hourly.weather_code[i]);
    const timeLabel = i === startIndex ? 'Now' : formatHour(data.hourly.time[i]);
    const rain = data.hourly.precipitation_probability[i];
    items.push(`<article class="hour-item"><span class="hour-time">${escapeHtml(timeLabel)}</span><span class="hour-icon" aria-label="${escapeHtml(details[0])}">${details[1]}</span><strong class="hour-temp">${temperature(data.hourly.temperature_2m[i])}°</strong><span class="hour-rain">${Number.isFinite(rain) && rain > 0 ? `☂ ${rain}%` : '&nbsp;'}</span></article>`);
  }
  elements.hourly.innerHTML = items.join('');
}

function formatHour(dateString) {
  const date = new Date(`${dateString}Z`);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', hour: 'numeric' }).format(date);
}

function renderWeekly(data) {
  const rows = data.daily.time.map((date, index) => {
    const details = weatherDetails(data.daily.weather_code[index]);
    const day = index === 0 ? 'Today' : formatDate(date, data.timezone, { weekday: 'short' });
    const shortDate = formatDate(date, data.timezone, { month: 'short', day: 'numeric' });
    const rain = data.daily.precipitation_probability_max[index];
    return `<div class="day-row"><div class="day-name">${escapeHtml(day)}<span class="day-date">${escapeHtml(shortDate)}</span></div><span class="day-icon" aria-label="${escapeHtml(details[0])}">${details[1]}</span><span class="day-condition">${escapeHtml(details[0])}</span><div class="day-temperatures"><span class="day-high">${temperature(data.daily.temperature_2m_max[index])}°</span><span class="day-low">${temperature(data.daily.temperature_2m_min[index])}°</span></div><span class="day-precip">${Number.isFinite(rain) && rain > 0 ? `☂ ${rain}%` : '—'}</span></div>`;
  });
  elements.weekly.innerHTML = rows.join('');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

let searchTimer;
let searchController;
async function searchCities(query) {
  if (searchController) searchController.abort();
  searchController = new AbortController();
  const request = searchController;
  if (query.trim().length < 2) {
    state.suggestionQuery = '';
    closeSuggestions();
    return;
  }
  state.suggestionQuery = query.trim().toLocaleLowerCase();
  renderSuggestionMessage('Searching…');
  try {
    const params = new URLSearchParams({ name: query.trim(), count: '6', language: navigator.language.slice(0, 2), format: 'json' });
    const data = await fetchJson(`${GEOCODING_BASE}?${params}`, { signal: request.signal });
    if (request !== searchController) return;
    state.suggestions = data.results || [];
    state.activeSuggestion = -1;
    if (!state.suggestions.length) {
      renderSuggestionMessage('No cities found. Try a different name.');
      return;
    }
    elements.suggestions.innerHTML = state.suggestions.map((place, index) => {
      const location = [place.admin1, place.country].filter(Boolean).join(', ');
      return `<li role="option" aria-selected="false"><button class="suggestion-option" type="button" data-index="${index}"><span class="suggestion-pin" aria-hidden="true">⌖</span><span class="suggestion-name">${escapeHtml(place.name)}</span><span class="suggestion-region">${escapeHtml(location)}</span></button></li>`;
    }).join('');
    openSuggestions();
  } catch (error) {
    if (request !== searchController) return;
    if (error.name === 'AbortError') return;
    renderSuggestionMessage(error.message || 'Could not search cities. Check your connection.');
  }
}

function renderSuggestionMessage(message) {
  elements.suggestions.innerHTML = `<li class="suggestions-message">${escapeHtml(message)}</li>`;
  openSuggestions();
}

function openSuggestions() {
  elements.suggestions.hidden = false;
  elements.search.setAttribute('aria-expanded', 'true');
}

function closeSuggestions() {
  elements.suggestions.hidden = true;
  elements.search.setAttribute('aria-expanded', 'false');
  state.activeSuggestion = -1;
}

function chooseSuggestion(index) {
  const place = state.suggestions[index];
  if (!place) return;
  closeSuggestions();
  loadWeather(place);
}

function renderFavorites() {
  elements.favoriteCount.textContent = `${state.favorites.length} saved`;
  elements.favoritesEmpty.hidden = state.favorites.length > 0;
  elements.favorites.innerHTML = state.favorites.map((place, index) => {
    const selected = state.location && samePlace(place, state.location);
    const temp = selected && state.weather ? `${temperature(state.weather.current.temperature_2m)}°` : '';
    return `<div class="favorite-chip"><button class="favorite-chip-main" data-favorite-index="${index}" type="button" style="display:flex;align-items:center;gap:10px;padding:0;border:0;color:inherit;background:none;cursor:pointer"><span class="favorite-chip-name">${escapeHtml(place.name)}</span>${temp ? `<span class="favorite-chip-temp">${temp}</span>` : ''}</button><button class="favorite-remove" data-remove-index="${index}" type="button" aria-label="Remove ${escapeHtml(place.name)} from favourites">×</button></div>`;
  }).join('');
}

function samePlace(a, b) {
  return a.id && b.id ? String(a.id) === String(b.id) : Math.abs(a.latitude - b.latitude) < .01 && Math.abs(a.longitude - b.longitude) < .01;
}

function updateFavoriteButton() {
  const saved = state.location && state.favorites.some(place => samePlace(place, state.location));
  elements.favoriteButton.classList.toggle('is-saved', Boolean(saved));
  elements.favoriteButton.textContent = saved ? '★' : '☆';
  elements.favoriteButton.setAttribute('aria-label', saved ? 'Remove city from favourites' : 'Add city to favourites');
  elements.favoriteButton.title = saved ? 'Remove from favourites' : 'Add to favourites';
}

function toggleFavorite() {
  if (!state.location) return;
  const index = state.favorites.findIndex(place => samePlace(place, state.location));
  if (index >= 0) state.favorites.splice(index, 1);
  else state.favorites.unshift({ name: state.location.name, admin1: state.location.admin1 || '', country: state.location.country || '', latitude: state.location.latitude, longitude: state.location.longitude, id: state.location.id || null });
  persist(STORAGE_KEYS.favorites, JSON.stringify(state.favorites));
  renderFavorites();
  updateFavoriteButton();
}

function setTheme(theme) {
  state.theme = theme;
  document.body.dataset.theme = theme;
  elements.themeButton.textContent = theme === 'dark' ? '☼' : '☾';
  elements.themeButton.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`);
  elements.themeButton.title = `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`;
  persist(STORAGE_KEYS.theme, theme);
}

function setUnit(unit) {
  state.unit = unit;
  elements.unitButton.innerHTML = `${unit === 'c' ? '<strong>°C</strong>' : '°C'} <span>/</span> ${unit === 'f' ? '<strong>°F</strong>' : '°F'}`;
  elements.unitButton.setAttribute('aria-label', `Switch to ${unit === 'c' ? 'Fahrenheit' : 'Celsius'}`);
  persist(STORAGE_KEYS.unit, unit);
  if (state.weather) {
    renderWeather(state.weather);
    renderFavorites();
  }
}

function useCurrentLocation() {
  clearStatus();
  if (!navigator.geolocation) {
    showStatus('Location detection is not supported by this browser.');
    return;
  }
  setLoading(true);
  navigator.geolocation.getCurrentPosition(position => {
    loadWeather({
      name: 'Your location',
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      country: '',
      admin1: ''
    });
  }, error => {
    setLoading(false);
    const messages = {
      1: 'Location permission was denied. You can enable it in your browser settings.',
      2: 'Your location is unavailable right now. Try searching for a city instead.',
      3: 'Location request timed out. Please try again.'
    };
    showStatus(messages[error.code] || 'Could not access your location. Try searching for a city instead.');
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}

document.querySelector('#search-form').addEventListener('submit', event => {
  event.preventDefault();
  const query = elements.search.value.trim();
  if (!query) return;
  if (state.suggestions.length && state.suggestionQuery === query.toLocaleLowerCase()) {
    chooseSuggestion(0);
    return;
  }
  window.clearTimeout(searchTimer);
  searchCities(query);
});
elements.search.addEventListener('input', () => {
  window.clearTimeout(searchTimer);
  searchTimer = window.setTimeout(() => searchCities(elements.search.value), 300);
});
elements.search.addEventListener('keydown', event => {
  if (elements.suggestions.hidden || !state.suggestions.length) {
    if (event.key === 'Escape') closeSuggestions();
    return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    state.activeSuggestion = (state.activeSuggestion + direction + state.suggestions.length) % state.suggestions.length;
    elements.suggestions.querySelectorAll('[role="option"]').forEach((option, index) => {
      option.setAttribute('aria-selected', String(index === state.activeSuggestion));
    });
  } else if (event.key === 'Enter' && state.activeSuggestion >= 0) {
    event.preventDefault();
    chooseSuggestion(state.activeSuggestion);
  } else if (event.key === 'Escape') closeSuggestions();
});
elements.suggestions.addEventListener('click', event => {
  const button = event.target.closest('[data-index]');
  if (button) chooseSuggestion(Number(button.dataset.index));
});
elements.favoriteButton.addEventListener('click', toggleFavorite);
elements.favorites.addEventListener('click', event => {
  const remove = event.target.closest('[data-remove-index]');
  if (remove) {
    state.favorites.splice(Number(remove.dataset.removeIndex), 1);
    persist(STORAGE_KEYS.favorites, JSON.stringify(state.favorites));
    renderFavorites();
    updateFavoriteButton();
    return;
  }
  const favorite = event.target.closest('[data-favorite-index]');
  if (favorite) loadWeather(state.favorites[Number(favorite.dataset.favoriteIndex)]);
});
elements.unitButton.addEventListener('click', () => setUnit(state.unit === 'c' ? 'f' : 'c'));
elements.themeButton.addEventListener('click', () => setTheme(state.theme === 'dark' ? 'light' : 'dark'));
document.querySelector('#location-button').addEventListener('click', useCurrentLocation);
document.addEventListener('click', event => {
  if (!event.target.closest('.search-wrap')) closeSuggestions();
});
window.addEventListener('online', () => { elements.offline.hidden = true; });
window.addEventListener('offline', () => { elements.offline.hidden = false; });

setTheme(state.theme === 'light' ? 'light' : 'dark');
setUnit(state.unit === 'f' ? 'f' : 'c');
renderFavorites();
loadWeather({ name: 'Seattle', admin1: 'Washington', country: 'United States', latitude: 47.6062, longitude: -122.3321 });
elements.offline.hidden = navigator.onLine;
