const $ = (id) => document.getElementById(id);
const STORAGE_KEY = "plantpilot_plants_v1";
const SAVED_KEY = "plantpilot_saved_days_v1";
let plants = loadPlants();
let weather = null;
let savedDays = Number(localStorage.getItem(SAVED_KEY) || 0);
let locationData = { name: "Frankfurt", latitude: 50.1109, longitude: 08.6821 };

function loadPlants() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; }
  catch { return []; }
}
function persist() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(plants));
  localStorage.setItem(SAVED_KEY, String(savedDays));
}
function dateOnly(date = new Date()) {
  const d = new Date(date); d.setHours(0,0,0,0);
  return d.toISOString().slice(0,10);
}
function daysSince(date) {
  return Math.floor((new Date(dateOnly()) - new Date(date + "T00:00:00")) / 86400000);
}
function addDays(date, amount) {
  const d = new Date(date + "T12:00:00"); d.setDate(d.getDate()+amount); return dateOnly(d);
}
function formatDate(date, options={day:"numeric",month:"short"}) {
  return new Date(date+"T12:00:00").toLocaleDateString(undefined, options);
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
function plantEmoji(type) {
  return ({Herb:"🌿",Vegetable:"🥬",Houseplant:"🪴",Flower:"🌸",Succulent:"🌵",Other:"🌱"})[type] || "🌱";
}
function weatherCode(code) {
  if (code === 0) return ["☀️","Clear sky"];
  if ([1,2].includes(code)) return ["🌤️","Partly cloudy"];
  if (code === 3) return ["☁️","Overcast"];
  if ([45,48].includes(code)) return ["🌫️","Foggy"];
  if ([51,53,55,56,57].includes(code)) return ["🌦️","Drizzle"];
  if ([61,63,65,66,67,80,81,82].includes(code)) return ["🌧️","Rain showers"];
  if ([71,73,75,77,85,86].includes(code)) return ["❄️","Snow"];
  if ([95,96,99].includes(code)) return ["⛈️","Thunderstorm"];
  return ["🌥️","Mixed conditions"];
}
async function fetchWeather() {
  $("currentCondition").textContent = "Updating forecast…";
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${locationData.latitude}&longitude=${locationData.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max&forecast_days=7&timezone=auto`;
    const response = await fetch(url);
    if (!response.ok) throw new Error("Weather service unavailable");
    weather = await response.json();
    renderWeather(); renderAll();
  } catch (error) {
    $("currentCondition").textContent = "Weather unavailable — check your connection";
    $("forecastList").innerHTML = '<div class="loading-line">Could not load forecast. Please try again.</div>';
    toast("Could not update weather. Please try again.");
  }
}
function renderWeather() {
  const c = weather.current, d = weather.daily, [icon, label] = weatherCode(c.weather_code);
  $("locationName").textContent = locationData.name;
  $("currentIcon").textContent = icon;
  $("currentTemp").textContent = `${Math.round(c.temperature_2m)}°`;
  $("currentCondition").textContent = label;
  $("currentHumidity").textContent = `${c.relative_humidity_2m}%`;
  $("todayRain").textContent = `${Number(d.precipitation_sum[0]).toFixed(1)} mm`;
  $("currentWind").textContent = `${Math.round(c.wind_speed_10m)} km/h`;
  $("rainExpected").textContent = `${Number(d.precipitation_sum[0]).toFixed(1)} mm`;
  $("forecastList").innerHTML = d.time.map((day,i) => {
    const [ico] = weatherCode(d.weather_code[i]);
    const name = i===0 ? "Today" : new Date(day+"T12:00:00").toLocaleDateString(undefined,{weekday:"short"});
    return `<div class="forecast-day"><span class="day-name">${name}</span><span class="day-icon">${ico}</span><strong>${Math.round(d.temperature_2m_max[i])}°</strong><small>${Math.round(d.temperature_2m_min[i])}° · ${Math.round(d.precipitation_probability_max[i] || 0)}%</small></div>`;
  }).join("");
}
function getAdvice(plant) {
  const elapsed = daysSince(plant.lastWatered);
  const due = elapsed >= Number(plant.interval);
  const rain = weather?.daily?.precipitation_sum?.[0] ?? 0;
  const rainChance = weather?.daily?.precipitation_probability_max?.[0] ?? 0;
  const outdoor = plant.place !== "Indoor";
  if (due && outdoor && (rain >= 3 || rainChance >= 70)) {
    return {kind:"rain",label:"Rain may help",detail:`Rain is forecast (${rain.toFixed(1)} mm, ${Math.round(rainChance)}% chance). Check the soil before watering; you may be able to postpone.`,action:"postpone"};
  }
  if (due) return {kind:"check",label:"Check soil today",detail:`It has been ${elapsed} day${elapsed===1?"":"s"} since the last watering. Check the soil and water if the top layer is dry.`,action:"water"};
  return {kind:"ok",label:"Looking good",detail:`Last watered ${elapsed} day${elapsed===1?"":"s"} ago. Next routine check in ${Math.max(0,Number(plant.interval)-elapsed)} day(s).`,action:"wait"};
}
function renderPlants() {
  $("totalPlants").textContent = plants.length;
  $("plantCount").textContent = plants.length;
  $("navPlantCount").textContent = plants.length;
  $("needAttention").textContent = plants.filter(p=>getAdvice(p).action!=="wait").length;
  $("savedWater").innerHTML = `${savedDays} <em>days</em>`;
  if (!plants.length) {
    $("plantList").innerHTML = '<div class="empty-state"><span>🪴</span>Your garden is waiting to grow.<br>Add your first plant to get started.</div>';
    return;
  }
  $("plantList").innerHTML = plants.map(p => {
    const a = getAdvice(p);
    return `<div class="plant-row"><div class="plant-emoji">${plantEmoji(p.type)}</div><div class="plant-info"><strong>${escapeHTML(p.name)}</strong><small>${escapeHTML(p.type)} · ${escapeHTML(p.place)} · every ${p.interval} days</small></div><span class="plant-status ${a.action==="wait"?"status-ok":"status-check"}">${a.label}</span><div class="row-actions"><button data-edit="${p.id}" title="Edit">✎</button><button data-delete="${p.id}" title="Delete">×</button></div></div>`;
  }).join("");
  $("plantList").querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editPlant(b.dataset.edit)));
  $("plantList").querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deletePlant(b.dataset.delete)));
}
function renderRecommendations() {
  if (!plants.length) {
    $("recommendations").innerHTML = '<div class="empty-state"><span>✨</span>Add plants to receive personalized care suggestions.</div>'; return;
  }
  const due = plants.map(p=>({p,a:getAdvice(p)})).filter(x=>x.a.action!=="wait");
  const items = due.length ? due : plants.slice(0,3).map(p=>({p,a:getAdvice(p)}));
  $("recommendations").innerHTML = items.slice(0,4).map(({p,a}) => {
    const icon = a.action==="postpone"?"🌧️":a.action==="water"?"💧":"🌿";
    return `<div class="recommendation"><div class="rec-icon">${icon}</div><div><strong>${escapeHTML(p.name)} — ${a.label}</strong><p>${a.detail}</p></div></div>`;
  }).join("");
}
function renderCalendar() {
  $("todayDate").textContent = new Date().toLocaleDateString(undefined,{weekday:"long",day:"numeric",month:"long"});
  if (!plants.length) {$("calendarList").innerHTML='<div class="empty-state">Your care schedule will appear here when you add plants.</div>';return;}
  const tasks = plants.map(p=>({p,due:addDays(p.lastWatered,Number(p.interval))})).sort((a,b)=>a.due.localeCompare(b.due)).slice(0,6);
  $("calendarList").innerHTML = tasks.map(({p,due})=>`<div class="calendar-item"><div class="calendar-datebox">${new Date(due+"T12:00:00").getDate()}<small>${new Date(due+"T12:00:00").toLocaleDateString(undefined,{month:"short"}).toUpperCase()}</small></div><div><strong>${escapeHTML(p.name)}</strong><small>Watering check · ${due < dateOnly() ? "Overdue" : due===dateOnly()?"Today":"Planned"}</small></div></div>`).join("");
}
function renderAll(){renderPlants();renderRecommendations();renderCalendar();}
function openModal(plant=null) {
  $("plantForm").reset();
  $("plantId").value=plant?.id||"";
  $("modalTitle").textContent=plant?"Edit plant":"Add a plant";
  $("plantName").value=plant?.name||"";
  $("plantType").value=plant?.type||"Herb";
  $("plantInterval").value=plant?.interval||3;
  $("lastWatered").value=plant?.lastWatered||dateOnly();
  $("plantPlace").value=plant?.place||"Outdoor";
  $("plantModal").classList.add("open");$("plantModal").setAttribute("aria-hidden","false");
  $("plantName").focus();
}
function closeModal(){$("plantModal").classList.remove("open");$("plantModal").setAttribute("aria-hidden","true");}
function editPlant(id){const p=plants.find(x=>x.id===id);if(p)openModal(p);}
function deletePlant(id){const p=plants.find(x=>x.id===id);if(!p)return;if(confirm(`Delete ${p.name} from your garden?`)){plants=plants.filter(x=>x.id!==id);persist();renderAll();toast("Plant removed.");}}
function toast(message){const el=$("toast");el.textContent=message;el.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove("show"),2400);}
$("plantForm").addEventListener("submit",e=>{
  e.preventDefault();
  const id=$("plantId").value || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
  const plant={id,name:$("plantName").value.trim(),type:$("plantType").value,interval:Number($("plantInterval").value),lastWatered:$("lastWatered").value,place:$("plantPlace").value};
  const index=plants.findIndex(p=>p.id===id);
  if(index>=0)plants[index]=plant;else plants.push(plant);
  persist();closeModal();renderAll();toast(index>=0?"Plant updated!":"Plant added to your garden!");
});
$("addPlant").addEventListener("click",()=>openModal());
$("addPlantTop").addEventListener("click",()=>openModal());
$("closeModal").addEventListener("click",closeModal);
$("cancelModal").addEventListener("click",closeModal);
$("plantModal").addEventListener("click",e=>{if(e.target===$("plantModal"))closeModal();});
$("refreshWeather").addEventListener("click",fetchWeather);
$("changeLocation").addEventListener("click",async()=>{
  const query=prompt("Enter a city or town:",locationData.name);
  if(!query?.trim())return;
  try{
    const r=await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query.trim())}&count=1&language=en&format=json`);
    const data=await r.json();
    if(!data.results?.length){toast("Location not found. Try another city.");return;}
    const place=data.results[0];locationData={name:[place.name,place.admin1,place.country].filter(Boolean).join(", "),latitude:place.latitude,longitude:place.longitude};
    await fetchWeather();toast("Location updated!");
  }catch{toast("Could not search for that location.");}
});
$("menuToggle").addEventListener("click",()=>$("sidebar").classList.toggle("open"));
document.querySelectorAll(".nav-link").forEach(link=>link.addEventListener("click",()=>$("sidebar").classList.remove("open")));
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeModal();});
renderAll();
fetchWeather();
