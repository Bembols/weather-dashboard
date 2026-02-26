/* =========================================
   AETHER — app.js
   ========================================= */

// ─── CONFIG ───────────────────────────────
// 🔑 Paste your OpenWeatherMap API key here:
const API_KEY  = "0f4d25f0c86208a7c57cd4ea9f0fadb0";
const BASE_URL = "https://api.openweathermap.org/data/2.5";
const GEO_URL  = "https://api.openweathermap.org/geo/1.0";

// ─── STATE ────────────────────────────────
let currentUnit        = "C";
let currentData        = null;
let debounceTimer      = null;
let activeIndex        = -1;
let currentSuggestions = [];
let recentSearches     = JSON.parse(localStorage.getItem("aether_recent") || "[]");

// ─── DOM ──────────────────────────────────
const searchInput      = document.getElementById("searchInput");
const searchBtn        = document.getElementById("searchBtn");
const loader           = document.getElementById("loader");
const dashboard        = document.getElementById("dashboard");
const emptyState       = document.getElementById("emptyState");
const errorMsg         = document.getElementById("errorMsg");
const errorText        = document.getElementById("errorText");
const suggestionsBox   = document.getElementById("suggestions");
const suggestionsList  = document.getElementById("suggestionsList");
const suggestionsLabel = document.getElementById("suggestionsLabel");

// ─── EVENTS ───────────────────────────────
searchBtn.addEventListener("click", () => {
  const val = searchInput.value.trim();
  if (val) { closeSuggestions(); handleSearch(val); }
});

searchInput.addEventListener("input", onSearchInput);
searchInput.addEventListener("keydown", onKeyDown);
searchInput.addEventListener("focus", () => {
  if (!searchInput.value.trim() && recentSearches.length > 0) showRecents();
});

document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrapper")) closeSuggestions();
});

// ─── SEARCH ───────────────────────────────
async function handleSearch(city) {
  if (!city) return;

  hideError();
  closeSuggestions();
  showLoader();

  try {
    const [current, forecast] = await Promise.all([
      fetchCurrentWeather(city),
      fetchForecast(city),
    ]);
    currentData = { current, forecast };
    renderDashboard(current, forecast);
    showDashboard();
    saveRecent(current.name);
  } catch (err) {
    showError(err.message);
    showEmpty();
  } finally {
    hideLoader();
  }
}

// ─── API CALLS ────────────────────────────
async function fetchCurrentWeather(city) {
  const res = await fetch(
    `${BASE_URL}/weather?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric`
  );
  if (res.status === 401) throw new Error("Invalid API key. Open app.js and paste your key at the top.");
  if (res.status === 404) throw new Error(`"${city}" not found. Try adding a country code, e.g. "Paris, FR".`);
  if (!res.ok) throw new Error("Something went wrong. Please try again.");
  return res.json();
}

async function fetchForecast(city) {
  const res = await fetch(
    `${BASE_URL}/forecast?q=${encodeURIComponent(city)}&appid=${API_KEY}&units=metric&cnt=40`
  );
  if (!res.ok) throw new Error("Could not load forecast data.");
  return res.json();
}

// ─── AUTOCOMPLETE ─────────────────────────
function onSearchInput() {
  const query = searchInput.value.trim();
  clearTimeout(debounceTimer);
  activeIndex = -1;

  if (query.length < 2) {
    if (recentSearches.length > 0) showRecents();
    else closeSuggestions();
    return;
  }

  showSuggestionsLoading();
  debounceTimer = setTimeout(() => fetchSuggestions(query), 320);
}

async function fetchSuggestions(query) {
  try {
    const res = await fetch(
      `${GEO_URL}/direct?q=${encodeURIComponent(query)}&limit=6&appid=${API_KEY}`
    );
    if (!res.ok) { closeSuggestions(); return; }
    const data = await res.json();
    currentSuggestions = data;
    renderSuggestions(data, query);
  } catch {
    closeSuggestions();
  }
}

function renderSuggestions(cities, query) {
  suggestionsList.innerHTML = "";
  activeIndex = -1;

  if (cities.length === 0) {
    suggestionsLabel.textContent = "No results";
    suggestionsList.innerHTML = `<div class="suggestions-empty">No cities found for "<strong>${query}</strong>"</div>`;
    suggestionsBox.classList.remove("hidden");
    return;
  }

  suggestionsLabel.textContent = "Suggested cities";
  suggestionsBox.classList.remove("hidden");

  cities.forEach((city, i) => {
    const li          = document.createElement("li");
    li.className      = "suggestion-item";
    li.dataset.index  = i;
    const flag        = countryCodeToFlag(city.country);
    const region      = [city.state, city.country].filter(Boolean).join(", ");
    const highlighted = highlightMatch(city.name, query);

    li.innerHTML = `
      <span class="suggestion-flag">${flag}</span>
      <div class="suggestion-details">
        <span class="suggestion-city">${highlighted}</span>
        <span class="suggestion-region">${region}</span>
      </div>
      <span class="suggestion-country-badge">${city.country}</span>`;

    li.addEventListener("mousedown", (e) => { e.preventDefault(); selectSuggestion(i); });
    suggestionsList.appendChild(li);
  });

  appendRecentSearches();
}

function showSuggestionsLoading() {
  suggestionsLabel.textContent = "Searching...";
  suggestionsList.innerHTML = `
    <div class="suggestions-loading">
      <div class="mini-spinner"></div>
      <span>Finding cities...</span>
    </div>`;
  suggestionsBox.classList.remove("hidden");
}

function appendRecentSearches() {
  if (recentSearches.length === 0) return;
  const div = document.createElement("div");
  div.className = "suggestion-divider";
  div.textContent = "Recent";
  suggestionsList.appendChild(div);

  recentSearches.slice(0, 3).forEach((name) => {
    const li = document.createElement("li");
    li.className = "suggestion-item";
    li.innerHTML = `
      <span class="suggestion-flag">🕐</span>
      <div class="suggestion-details">
        <span class="suggestion-city">${name}</span>
        <span class="suggestion-region">Recent search</span>
      </div>`;
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      searchInput.value = name;
      closeSuggestions();
      handleSearch(name);
    });
    suggestionsList.appendChild(li);
  });
}

function showRecents() {
  suggestionsList.innerHTML = "";
  suggestionsLabel.textContent = "Recent searches";
  suggestionsBox.classList.remove("hidden");
  currentSuggestions = [];

  recentSearches.slice(0, 5).forEach((name) => {
    const li = document.createElement("li");
    li.className = "suggestion-item";
    li.innerHTML = `
      <span class="suggestion-flag">🕐</span>
      <div class="suggestion-details">
        <span class="suggestion-city">${name}</span>
        <span class="suggestion-region">Recent search</span>
      </div>`;
    li.addEventListener("mousedown", (e) => {
      e.preventDefault();
      searchInput.value = name;
      closeSuggestions();
      handleSearch(name);
    });
    suggestionsList.appendChild(li);
  });
}

// ─── KEYBOARD NAV ─────────────────────────
function onKeyDown(e) {
  const items = suggestionsList.querySelectorAll(".suggestion-item");

  if (e.key === "Enter") {
    e.preventDefault();
    if (activeIndex >= 0 && activeIndex < currentSuggestions.length) {
      selectSuggestion(activeIndex);
    } else {
      const val = searchInput.value.trim();
      if (val) { closeSuggestions(); handleSearch(val); }
    }
    return;
  }

  if (!items.length) return;

  if (e.key === "ArrowDown") {
    e.preventDefault();
    activeIndex = Math.min(activeIndex + 1, items.length - 1);
    updateActive(items);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    activeIndex = Math.max(activeIndex - 1, -1);
    updateActive(items);
  } else if (e.key === "Escape") {
    closeSuggestions(); searchInput.blur();
  }
}

function updateActive(items) {
  items.forEach((el, i) => {
    el.classList.toggle("active", i === activeIndex);
    if (i === activeIndex) {
      el.scrollIntoView({ block: "nearest" });
      if (currentSuggestions[i]) searchInput.value = currentSuggestions[i].name;
    }
  });
}

function selectSuggestion(i) {
  const city  = currentSuggestions[i];
  if (!city) return;
  const query = city.state ? `${city.name},${city.state},${city.country}` : `${city.name},${city.country}`;
  searchInput.value = city.name;
  closeSuggestions();
  handleSearch(query);
}

function closeSuggestions() {
  suggestionsBox.classList.add("hidden");
  activeIndex = -1;
}

// ─── RENDER ───────────────────────────────
function renderDashboard(current, forecast) {
  renderHero(current);
  renderStats(current);
  renderSunTimes(current);
  renderForecast(forecast);
  applyTheme(current.weather[0].main);
}

function renderHero(d) {
  const tempC  = Math.round(d.main.temp);
  const feelsC = Math.round(d.main.feels_like);
  document.getElementById("cityName").textContent     = d.name;
  document.getElementById("countryDate").textContent  = `${d.sys.country} · ${formatDate(new Date())}`;
  document.getElementById("weatherDesc").textContent  = d.weather[0].description;
  document.getElementById("weatherIconLarge").textContent = getWeatherEmoji(d.weather[0].id);
  document.getElementById("weatherBadge").textContent     = d.weather[0].main;
  updateTemp(tempC, feelsC);
}

function updateTemp(tempC, feelsC) {
  const [t, f] = currentUnit === "C"
    ? [`${tempC}°`, `${feelsC}°C`]
    : [`${cToF(tempC)}°`, `${cToF(feelsC)}°F`];
  document.getElementById("tempValue").textContent  = t;
  document.getElementById("feelsLike").textContent  = f;
}

function renderStats(d) {
  document.getElementById("humidity").textContent   = `${d.main.humidity}%`;
  document.getElementById("windSpeed").textContent  = `${Math.round(d.wind.speed * 3.6)} km/h`;
  document.getElementById("visibility").textContent = d.visibility
    ? `${(d.visibility / 1000).toFixed(1)} km` : "N/A";
  document.getElementById("pressure").textContent   = `${d.main.pressure} hPa`;
  document.getElementById("humidityBar").style.width = `${d.main.humidity}%`;
}

function renderSunTimes(d) {
  const rise = new Date(d.sys.sunrise * 1000);
  const set  = new Date(d.sys.sunset  * 1000);
  document.getElementById("sunrise").textContent = formatTime(rise);
  document.getElementById("sunset").textContent  = formatTime(set);

  const pct = Math.min(Math.max((Date.now() - rise) / (set - rise), 0), 1);
  const dot = document.getElementById("sunDot");
  if (dot) {
    dot.setAttribute("cx", bezier(10, 100, 190, pct));
    dot.setAttribute("cy", bezier(75, 5, 75, pct));
  }
}

function bezier(p0, p1, p2, t) {
  return (1-t)*(1-t)*p0 + 2*(1-t)*t*p1 + t*t*p2;
}

function renderForecast(data) {
  const grid = document.getElementById("forecastGrid");
  grid.innerHTML = "";
  getDailyForecast(data.list).forEach((item, i) => {
    const hi  = Math.round(item.main.temp_max);
    const lo  = Math.round(item.main.temp_min);
    const [h, l] = currentUnit === "C"
      ? [`${hi}°C`, `${lo}°C`]
      : [`${cToF(hi)}°F`, `${cToF(lo)}°F`];

    const card = document.createElement("div");
    card.className = "forecast-day";
    card.style.animationDelay = `${i * 0.07}s`;
    card.innerHTML = `
      <p class="forecast-day-name">${formatDay(new Date(item.dt * 1000))}</p>
      <span class="forecast-icon">${getWeatherEmoji(item.weather[0].id)}</span>
      <span class="forecast-high">${h}</span>
      <span class="forecast-low">${l}</span>
      <p class="forecast-desc">${item.weather[0].description}</p>`;
    grid.appendChild(card);
  });
}

function getDailyForecast(list) {
  const seen = {}, days = [];
  list.forEach((item) => {
    const d   = new Date(item.dt * 1000);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (!seen[key]) { seen[key] = true; days.push(item); }
  });
  return days.slice(1, 6);
}

// ─── UNIT TOGGLE ──────────────────────────
function switchUnit(unit) {
  if (currentUnit === unit || !currentData) return;
  currentUnit = unit;
  document.getElementById("btnC").classList.toggle("active", unit === "C");
  document.getElementById("btnF").classList.toggle("active", unit === "F");
  const { current, forecast } = currentData;
  updateTemp(Math.round(current.main.temp), Math.round(current.main.feels_like));
  renderForecast(forecast);
}

// ─── THEME ────────────────────────────────
function applyTheme(main) {
  const map = {
    Clear:"theme-clear", Clouds:"theme-cloudy",
    Rain:"theme-rain", Drizzle:"theme-rain",
    Snow:"theme-snow", Thunderstorm:"theme-storm"
  };
  document.body.className = document.body.className.replace(/theme-\w+/g, "");
  document.body.classList.add(map[main] || "theme-clear");
}

// ─── EMOJIS ───────────────────────────────
function getWeatherEmoji(id) {
  if (id >= 200 && id < 300) return "⛈️";
  if (id >= 300 && id < 400) return "🌧️";
  if (id >= 500 && id < 600) return "🌦️";
  if (id >= 600 && id < 700) return "❄️";
  if (id >= 700 && id < 800) return "🌫️";
  if (id === 800)             return "☀️";
  if (id === 801)             return "🌤️";
  if (id === 802)             return "⛅";
  if (id >= 803)              return "☁️";
  return "🌡️";
}

// ─── UTILS ────────────────────────────────
function cToF(c)       { return Math.round(c * 9/5 + 32); }
function formatDate(d) { return d.toLocaleDateString("en-US", { weekday:"long", month:"long", day:"numeric" }); }
function formatTime(d) { return d.toLocaleTimeString("en-US", { hour:"2-digit", minute:"2-digit", hour12:true }); }
function formatDay(d)  { return d.toLocaleDateString("en-US", { weekday:"short" }); }

function highlightMatch(text, q) {
  const s = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return text.replace(new RegExp(`(${s})`, "gi"), "<mark>$1</mark>");
}
function countryCodeToFlag(code) {
  if (!code || code.length !== 2) return "🌍";
  return [...code.toUpperCase()].map(c => String.fromCodePoint(0x1F1E6 - 65 + c.charCodeAt(0))).join("");
}
function saveRecent(name) {
  recentSearches = [name, ...recentSearches.filter(c => c !== name)].slice(0, 5);
  localStorage.setItem("aether_recent", JSON.stringify(recentSearches));
}

// ─── UI STATE ─────────────────────────────
function showLoader()    { loader.classList.remove("hidden"); }
function hideLoader()    { loader.classList.add("hidden"); }
function showDashboard() { dashboard.classList.remove("hidden"); emptyState.classList.add("hidden"); }
function showEmpty()     { emptyState.classList.remove("hidden"); dashboard.classList.add("hidden"); }
function showError(msg)  { errorText.textContent = msg; errorMsg.classList.remove("hidden"); }
function hideError()     { errorMsg.classList.add("hidden"); }