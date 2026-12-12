const STORAGE_KEY = "weather-favorites";
let currentCity = null;   // 지금 화면에 표시 중인 도시
let chart = null;         // Chart.js 객체
let favorites = loadFavorites();

// ---------- 상태 안내 ----------
function setStatus(type, message) {
  $("#status").removeClass().addClass(type).text(message);
}

// ---------- 데이터 조회 ----------
async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}

// 1) cities.json에서 먼저 찾고, 2) 없으면 지오코딩 API로 검색
async function findCity(keyword) {
  const cities = await fetchJson("cities.json");
  const local = cities.find(c => c.name === keyword);
  if (local) return local;

  const url = "https://geocoding-api.open-meteo.com/v1/search?count=1&language=ko&name="
    + encodeURIComponent(keyword);
  const data = await fetchJson(url);
  if (!data.results) return null;
  const r = data.results[0];
  return { name: r.name, lat: r.latitude, lon: r.longitude };
}

function getWeather(city) {
  const url = "https://api.open-meteo.com/v1/forecast"
    + `?latitude=${city.lat}&longitude=${city.lon}`
    + "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m"
    + "&hourly=temperature_2m,precipitation_probability"
    + "&forecast_hours=24&timezone=auto";
  return fetchJson(url);
}

// 검색과 즐겨찾기 클릭이 함께 쓰는 함수
async function showWeather(findTarget) {
  const $button = $("#search-form button").prop("disabled", true);
  $(".fav-load").prop("disabled", true);
  setStatus("loading", "날씨를 불러오는 중입니다...");
  $("#result").hide();

  try {
    const city = await findTarget();
    if (!city) {
      setStatus("empty", "검색 결과가 없습니다. 도시 이름을 확인해 주세요.");
      return;
    }
    const weather = await getWeather(city);
    currentCity = city;
    render(city, weather);
    setStatus("success", "조회가 완료되었습니다.");
  } catch (error) {
    console.error(error);
    setStatus("error", "요청에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  } finally {
    $button.prop("disabled", false);
    $(".fav-load").prop("disabled", false);
  }
}

// ---------- 화면 출력 ----------
function getAdvice(temp, rain) {
  let clothes;
  if (temp < 5) clothes = "두꺼운 패딩과 목도리를 챙기세요.";
  else if (temp < 12) clothes = "코트나 두꺼운 겉옷이 좋아요.";
  else if (temp < 20) clothes = "가벼운 겉옷을 걸치세요.";
  else if (temp < 27) clothes = "긴팔이나 반팔이면 충분해요.";
  else clothes = "시원한 옷을 입고 물을 챙기세요.";
  return rain >= 50 ? clothes + " 24시간 안에 비나 눈이 올 수 있으니 우산을 챙기세요!" : clothes;
}

function render(city, weather) {
  const now = weather.current;
  const hourly = weather.hourly;
  // 그래프와 같은 24시간 범위에서 가장 높은 강수확률
  const maxRain = Math.max(...hourly.precipitation_probability.map(v => v ?? 0));

  $("#city-name").text(city.name);
  $("#temp").text(`${now.temperature_2m}°C`);
  $("#detail").text(`체감 ${now.apparent_temperature}°C · 습도 ${now.relative_humidity_2m}% · 바람 ${now.wind_speed_10m}km/h`);
  $("#advice").text(getAdvice(now.apparent_temperature, maxRain));

  // 결과 카드를 펼친 뒤 옷차림 안내를 강조
  $("#result").stop(true, true).slideDown(400, function () {
    $("#advice").hide().fadeIn(600);
  });

  drawChart(hourly);
}

function drawChart(hourly) {
  if (chart) chart.destroy();   // 이전 그래프 제거
  chart = new Chart($("#chart")[0], {
    data: {
      labels: hourly.time.map(t => t.slice(11, 16)),
      datasets: [
        { type: "line", label: "기온(°C)", data: hourly.temperature_2m,
          borderColor: "#e65100", backgroundColor: "#e65100", yAxisID: "y" },
        { type: "bar", label: "강수확률(%)", data: hourly.precipitation_probability,
          backgroundColor: "#90caf9", yAxisID: "rain" }
      ]
    },
    options: {
      scales: {
        y: { position: "left" },
        rain: { position: "right", min: 0, max: 100, grid: { drawOnChartArea: false } }
      }
    }
  });
}

// ---------- 즐겨찾기 ----------
function loadFavorites() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveFavorites() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
}

function renderFavorites() {
  const $list = $("#fav-list").empty();
  favorites.forEach((city, index) => {
    $("<li>")
      .attr("data-index", index)
      .append($("<button>").addClass("fav-load").text(city.name))
      .append($("<button>").addClass("fav-del").text("삭제"))
      .appendTo($list);
  });
  $("#fav-empty").toggle(favorites.length === 0);
}

// ---------- 이벤트 ----------
$("#search-form").on("submit", function (event) {
  event.preventDefault();
  const keyword = $("#city-input").val().trim();
  if (keyword.length < 2) {
    setStatus("error", "도시 이름을 2글자 이상 입력해 주세요.");
    $("#city-input").trigger("focus");
    return;
  }
  showWeather(() => findCity(keyword));
});

$("#fav-add").on("click", function () {
  if (favorites.some(c => c.lat === currentCity.lat && c.lon === currentCity.lon)) {
    setStatus("error", "이미 저장한 도시입니다.");
    return;
  }
  favorites.push(currentCity);
  saveFavorites();
  renderFavorites();
  setStatus("success", `즐겨찾기에 저장했습니다: ${currentCity.name}`);
});

// 나중에 추가되는 버튼이므로 이벤트 위임 사용
$("#fav-list").on("click", ".fav-load", function () {
  const city = favorites[$(this).parent().data("index")];
  showWeather(async () => city);
});

$("#fav-list").on("click", ".fav-del", function () {
  const index = $(this).parent().data("index");
  $(".fav-del").prop("disabled", true);   // 삭제 중 중복 클릭 방지
  $(this).parent().fadeOut(300, function () {
    favorites.splice(index, 1);
    saveFavorites();
    renderFavorites();
  });
});

renderFavorites();
