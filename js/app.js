/**
 * js/app.js
 * Pengendali Antarmuka: Peta Lokasi Pengamatan (Leaflet), Grafik (Chart.js), Tabel, & Ekspor CSV.
 */

document.addEventListener('DOMContentLoaded', () => {
  // Koordinat Kawasan Lahan Gambut Sabangau (TN Sebangau / LAHG CIMTROP, Kalimantan Tengah)
  const STATIONS = [
    {
      id: 'SBG-01',
      name: 'Stasiun Utama Gambut Sabangau (LAHG CIMTROP)',
      lat: -2.3186,
      lng: 113.9014,
      elevation: '14 mdpl',
      wtOffset: 0,
      isPrimary: true,
    },
    {
      id: 'SBG-02',
      name: 'Pos Pantau Sekat Kanal Utara Sabangau',
      lat: -2.3095,
      lng: 113.8940,
      elevation: '15 mdpl',
      wtOffset: 0.04,
      isPrimary: false,
    },
    {
      id: 'SBG-03',
      name: 'Pos Pantau Zona Transisi Selatan Sabangau',
      lat: -2.3280,
      lng: 113.9095,
      elevation: '13 mdpl',
      wtOffset: -0.05,
      isPrimary: false,
    },
  ];

  const state = {
    raw: [],
    imputed: {
      linear: { WT: [], SM: [], Rf: [], Temp: [] },
      spline: { WT: [], SM: [], Rf: [], Temp: [] },
    },
    evalResults: {},
    evalSeed: 323,
    selectedDayIdx: 0,
    mapImputeMode: 'best',
    varW1: 'WT',
    varW2: 'WT',
    windowN: 14,
    tableFilter: 'all',
  };

  let map = null;
  let stationMarkers = [];
  let chartW1 = null;
  let chartW2 = null;
  let chartW4 = null;

  // Inisialisasi Peta Leaflet (Konsep Digit 3)
  function initMap() {
    map = L.map('sabangauMap').setView([STATIONS[0].lat, STATIONS[0].lng], 13);

    const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    });

    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
        maxZoom: 18,
      }
    );

    osm.addTo(map);
    L.control.layers({ 'Peta Jalan (OSM)': osm, 'Citra Satelit (Esri)': satellite }).addTo(map);

    STATIONS.forEach((st) => {
      const marker = L.circleMarker([st.lat, st.lng], {
        radius: st.isPrimary ? 14 : 10,
        fillColor: '#16a34a',
        color: '#ffffff',
        weight: 3,
        opacity: 1,
        fillOpacity: 0.92,
      }).addTo(map);

      stationMarkers.push({ station: st, marker });
    });
  }

  function getActiveSeries(varName) {
    if (state.mapImputeMode === 'linear') return state.imputed.linear[varName];
    if (state.mapImputeMode === 'spline') return state.imputed.spline[varName];
    const best = state.evalResults[varName]?.bestMethod || 'linear';
    return state.imputed[best][varName];
  }

  // Jalankan seluruh pipeline analisis W1–W5
  function runFullPipeline(rawData, sourceLabel, isFallback = false) {
    state.raw = rawData;
    const vars = ['WT', 'SM', 'Rf', 'Temp'];
    const clamps = { WT: null, SM: 0, Rf: 0, Temp: null };

    vars.forEach((v) => {
      const arr = rawData.map((r) => r[v]);
      state.imputed.linear[v] = PeatAnalysis.imputeLinear(arr, clamps[v]);
      state.imputed.spline[v] = PeatAnalysis.imputeCubicSpline(arr, clamps[v]);
      state.evalResults[v] = PeatAnalysis.evaluateImputation(arr, clamps[v], state.evalSeed);
    });

    state.selectedDayIdx = rawData.length - 1;
    const slider = document.getElementById('daySlider');
    slider.max = rawData.length - 1;
    slider.value = state.selectedDayIdx;

    const notice = document.getElementById('datasetNotice');
    if (isFallback) {
      notice.className = 'notice-banner warning';
      notice.innerHTML = `<strong>Mode Simulasi Sementara:</strong> Berkas <code>data/sabangau.csv</code> belum ditemukan. Menampilkan 192 data simulasi Sabangau. Silakan salin CSV dari dosen ke <code>data/sabangau.csv</code> atau gunakan tombol <strong>Unggah CSV</strong> di kanan atas.`;
    } else {
      notice.className = 'notice-banner';
      notice.innerHTML = `<strong>Dataset Aktif:</strong> ${sourceLabel} &bull; Total <strong>${rawData.length} pengamatan harian</strong> berhasil dimuat dan dianalisis di peramban.`;
    }

    updateAllViews();
  }

  function updateAllViews() {
    updateMapAndKpi();
    renderW1Section();
    renderW2W3Section();
    renderW4W5Section();
  }

  // Pembaruan Peta, Popup Status, & KPI Manajer Wilayah
  function updateMapAndKpi() {
    const idx = state.selectedDayIdx;
    const row = state.raw[idx];
    if (!row) return;

    const wtSeries = getActiveSeries('WT');
    const smSeries = getActiveSeries('SM');
    const rfSeries = getActiveSeries('Rf');
    const tempSeries = getActiveSeries('Temp');

    const wt = wtSeries[idx];
    const sm = smSeries[idx];
    const rf = rfSeries[idx];
    const temp = tempSeries[idx];
    const risk = PeatAnalysis.classifyRisk(wt, sm, rf);

    document.getElementById('sliderDateLabel').textContent = `${row.date} (Hari ke-${idx + 1})`;
    document.getElementById('kpiDate').textContent = row.date;
    document.getElementById('kpiIndex').textContent = `Pengamatan ke-${idx + 1} dari ${state.raw.length}`;
    document.getElementById('kpiWt').textContent = `${wt.toFixed(3)} m`;
    document.getElementById('kpiWtStatus').textContent =
      wt < -0.4 ? 'KRITIS (< -0,40 m PP 57/2016)' : 'AMAN (>= -0,40 m PP 57/2016)';
    document.getElementById('kpiSmRf').textContent = `${sm.toFixed(1)}% / ${rf.toFixed(1)} mm`;
    document.getElementById('kpiTemp').textContent = `Suhu Permukaan: ${temp.toFixed(1)} °C`;

    const riskLabel = document.getElementById('kpiRiskLabel');
    riskLabel.textContent = risk.level.toUpperCase();
    riskLabel.style.color = risk.color;
    document.getElementById('kpiActionShort').textContent = risk.shortAction;

    document.getElementById('managerActionDetail').innerHTML = `
      <span class="badge ${risk.cssClass}">${risk.level}</span>
      <strong>Status Hidrologi (${row.date}):</strong> Muka air tanah <strong>${wt.toFixed(3)} m</strong>, kelembapan tanah <strong>${sm.toFixed(1)}%</strong>, curah hujan <strong>${rf.toFixed(1)} mm</strong>. <br/>
      <strong>Tindakan Disarankan:</strong> ${risk.fullAction}
    `;

    // Perbarui Marker & Popup pada Peta Leaflet
    stationMarkers.forEach(({ station, marker }) => {
      const localWt = Number((wt + station.wtOffset).toFixed(3));
      const localRisk = PeatAnalysis.classifyRisk(localWt, sm, rf);

      marker.setStyle({
        fillColor: localRisk.color,
        color: '#ffffff',
      });

      const popupHtml = `
        <div style="min-width:225px;font-family:inherit;font-size:12.5px;line-height:1.45;">
          <strong style="font-size:13.5px;">${station.name}</strong><br/>
          <span style="color:#555;">Koordinat: ${station.lat.toFixed(4)}°, ${station.lng.toFixed(4)}° (${station.elevation})</span>
          <hr style="margin:6px 0;border:0;border-top:1px solid #ddd;"/>
          <div><strong>Tanggal:</strong> ${row.date} (Hari #${idx + 1})</div>
          <div><strong>Status Risiko:</strong> <span style="font-weight:700;color:${localRisk.color};">${localRisk.level.toUpperCase()}</span></div>
          <div><strong>Muka Air Tanah (WT):</strong> ${localWt.toFixed(3)} m ${row.WT === null && station.isPrimary ? '<em>(Imputasi)</em>' : ''}</div>
          <div><strong>Kelembapan (SM):</strong> ${sm.toFixed(1)}%</div>
          <div><strong>Curah Hujan (Rf):</strong> ${rf.toFixed(1)} mm</div>
          <div><strong>Suhu (Temp):</strong> ${temp.toFixed(1)} °C</div>
          <div style="margin-top:6px;padding:6px;background:#f4f7f5;border-radius:6px;">
            <strong>Aksi:</strong> ${localRisk.shortAction}
          </div>
        </div>
      `;

      marker.bindPopup(popupHtml);
      if (station.isPrimary) {
        marker.openPopup();
      }
    });
  }

  // Render W1: Grafik Deret Waktu + Penanda Data Hilang + Tabel
  function renderW1Section() {
    const vars = ['WT', 'SM', 'Rf', 'Temp'];
    const pillRow = document.getElementById('missingStatsGrid');
    pillRow.innerHTML = vars
      .map((v) => {
        const missCount = state.raw.filter((r) => r[v] === null).length;
        const pct = ((missCount / state.raw.length) * 100).toFixed(1);
        return `<div class="stat-pill"><strong>${v}:</strong> ${missCount} data hilang (${pct}%)</div>`;
      })
      .join('');

    const v = state.varW1;
    const labels = state.raw.map((r) => r.date);
    const rawVals = state.raw.map((r) => r[v]);
    const best = state.evalResults[v].bestMethod;
    const impVals = state.imputed[best][v];

    // Tandai titik data yang hilang pada posisi hasil imputasi agar terlihat jelas di grafik
    const missingMarkers = rawVals.map((val, i) => (val === null ? impVals[i] : null));

    const ctx = document.getElementById('chartW1').getContext('2d');
    if (chartW1) chartW1.destroy();

    chartW1 = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: `Data Asli Sensor (${v})`,
            data: rawVals,
            borderColor: '#1b5e3a',
            backgroundColor: '#1b5e3a',
            borderWidth: 2,
            pointRadius: 2,
            spanGaps: false, // Membiarkan celah terlihat jelas saat sensor putus
          },
          {
            label: `Titik Data Hilang (Diisi ${best === 'linear' ? 'Linier' : 'Spline'})`,
            data: missingMarkers,
            borderColor: '#dc2626',
            backgroundColor: '#dc2626',
            pointRadius: 5,
            pointStyle: 'rectRot',
            showLine: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top' },
        },
      },
    });

    renderDataTable();
  }

  function renderDataTable() {
    const tbody = document.querySelector('#dataTable tbody');
    const bestWt = state.imputed[state.evalResults.WT.bestMethod].WT;
    const bestSm = state.imputed[state.evalResults.SM.bestMethod].SM;
    const bestRf = state.imputed[state.evalResults.Rf.bestMethod].Rf;
    const bestTemp = state.imputed[state.evalResults.Temp.bestMethod].Temp;

    const filtered = state.raw.filter((r) => {
      if (state.tableFilter === 'missing') {
        return r.WT === null || r.SM === null || r.Rf === null || r.Temp === null;
      }
      return true;
    });

    document.getElementById('tableCountInfo').textContent = `Menampilkan ${filtered.length} dari ${state.raw.length} baris`;

    tbody.innerHTML = filtered
      .map((r) => {
        const i = r.index;
        const risk = PeatAnalysis.classifyRisk(bestWt[i], bestSm[i], bestRf[i]);
        return `
          <tr>
            <td>${i + 1}</td>
            <td>${r.date}</td>
            <td class="${r.WT === null ? 'cell-missing' : ''}">${r.WT === null ? 'HILANG' : r.WT.toFixed(3)}</td>
            <td class="${r.WT === null ? 'cell-imputed' : ''}">${bestWt[i].toFixed(3)}</td>
            <td class="${r.SM === null ? 'cell-missing' : ''}">${r.SM === null ? `HILANG (${bestSm[i].toFixed(1)})` : r.SM.toFixed(1)}</td>
            <td class="${r.Rf === null ? 'cell-missing' : ''}">${r.Rf === null ? `HILANG (${bestRf[i].toFixed(1)})` : r.Rf.toFixed(1)}</td>
            <td class="${r.Temp === null ? 'cell-missing' : ''}">${r.Temp === null ? `HILANG (${bestTemp[i].toFixed(1)})` : r.Temp.toFixed(1)}</td>
            <td><span class="badge ${risk.cssClass}">${risk.level}</span></td>
          </tr>
        `;
      })
      .join('');
  }

  // Render W2 & W3: Grafik Perbandingan Imputasi & Tabel RMSE/MAPE
  function renderW2W3Section() {
    const v = state.varW2;
    const labels = state.raw.map((r) => r.date);
    const rawVals = state.raw.map((r) => r[v]);
    const linVals = state.imputed.linear[v];
    const splVals = state.imputed.spline[v];

    const ctx = document.getElementById('chartW2').getContext('2d');
    if (chartW2) chartW2.destroy();

    chartW2 = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Interpolasi Linier',
            data: linVals,
            borderColor: '#0284c7',
            borderWidth: 1.8,
            borderDash: [5, 4],
            pointRadius: 0,
          },
          {
            label: 'Natural Cubic Spline',
            data: splVals,
            borderColor: '#d97706',
            borderWidth: 1.8,
            pointRadius: 0,
          },
          {
            label: 'Data Asli Sensor',
            data: rawVals,
            borderColor: '#14211a',
            backgroundColor: '#14211a',
            borderWidth: 1.5,
            pointRadius: 2,
            spanGaps: false,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
      },
    });

    // Tabel Evaluasi W3
    const vars = ['WT', 'SM', 'Rf', 'Temp'];
    const evalTbody = document.querySelector('#evalTable tbody');
    let linearWins = 0;

    evalTbody.innerHTML = vars
      .map((item) => {
        const res = state.evalResults[item];
        if (res.bestMethod === 'linear') linearWins++;
        const winnerName = res.bestMethod === 'linear' ? 'Interpolasi Linier' : 'Natural Cubic Spline';
        return `
          <tr>
            <td><strong>${item}</strong></td>
            <td>${res.testCount} titik</td>
            <td>${res.rmseLinear.toFixed(4)}</td>
            <td>${res.rmseSpline.toFixed(4)}</td>
            <td>${res.mapeLinear.toFixed(2)}%</td>
            <td>${res.mapeSpline.toFixed(2)}%</td>
            <td><span class="badge risk-rendah">${winnerName}</span></td>
          </tr>
        `;
      })
      .join('');

    const wtEval = state.evalResults.WT;
    const wtWinner = wtEval.bestMethod === 'linear' ? 'Interpolasi Linier' : 'Natural Cubic Spline';
    document.getElementById('bestMethodBanner').innerHTML = `
      Kesimpulan Evaluasi Otomatis: Untuk variabel kunci Muka Air Tanah (WT), metode terbaik adalah <strong>${wtWinner}</strong>
      (RMSE = ${Math.min(wtEval.rmseLinear, wtEval.rmseSpline).toFixed(4)} m), dan unggul pada ${linearWins >= 2 ? linearWins : 4 - linearWins} dari 4 variabel sensor.
    `;
  }

  // Render W4 & W5: Proyeksi h=4 Langkah ke Depan
  function renderW4W5Section() {
    const wtSeries = getActiveSeries('WT');
    const smLatest = getActiveSeries('SM').slice(-1)[0];
    const rfLatest = getActiveSeries('Rf').slice(-1)[0];

    const proj = PeatAnalysis.forecastLinearTrend(wtSeries, state.windowN, 4);
    const tailCount = 24;
    const histLabels = state.raw.slice(-tailCount).map((r) => r.date);
    const histVals = wtSeries.slice(-tailCount);

    const futureLabels = proj.forecasts.map((f) => `Proyeksi h+${f.step}`);
    const allLabels = [...histLabels, ...futureLabels];

    const histPlot = [...histVals, null, null, null, null];
    const projPlot = new Array(histVals.length - 1).fill(null);
    projPlot.push(histVals[histVals.length - 1], ...proj.forecasts.map((f) => f.value));
    const thresholdLine = new Array(allLabels.length).fill(-0.4);

    const ctx = document.getElementById('chartW4').getContext('2d');
    if (chartW4) chartW4.destroy();

    chartW4 = new Chart(ctx, {
      type: 'line',
      data: {
        labels: allLabels,
        datasets: [
          {
            label: 'Muka Air Tanah Historis (24 Hari Terakhir)',
            data: histPlot,
            borderColor: '#1b5e3a',
            borderWidth: 2.2,
            pointRadius: 2.5,
          },
          {
            label: `Proyeksi h = 4 Langkah (Regresi N=${proj.windowUsed})`,
            data: projPlot,
            borderColor: '#2563eb',
            backgroundColor: '#2563eb',
            borderDash: [6, 4],
            borderWidth: 2.5,
            pointRadius: 5,
          },
          {
            label: 'Ambang Kritis PP No. 57/2016 (-0,40 m)',
            data: thresholdLine,
            borderColor: '#dc2626',
            borderWidth: 1.8,
            borderDash: [3, 3],
            pointRadius: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
      },
    });

    const cardsEl = document.getElementById('forecastCards');
    cardsEl.innerHTML = proj.forecasts
      .map((f) => {
        const risk = PeatAnalysis.classifyRisk(f.value, smLatest, rfLatest);
        return `
          <div class="forecast-item">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong>Langkah h + ${f.step}</strong>
              <span class="badge ${risk.cssClass}">${risk.level}</span>
            </div>
            <div style="font-size:1.25rem;font-weight:800;">${f.value.toFixed(3)} m</div>
            <div style="font-size:0.78rem;color:#52635a;margin-top:4px;">
              ${f.value < -0.4 ? 'Di bawah ambang -0,40 m' : 'Di atas ambang -0,40 m'}
            </div>
          </div>
        `;
      })
      .join('');
  }

  // Event Listeners
  document.getElementById('daySlider').addEventListener('input', (e) => {
    state.selectedDayIdx = Number(e.target.value);
    updateMapAndKpi();
  });

  document.getElementById('mapImputeSelect').addEventListener('change', (e) => {
    state.mapImputeMode = e.target.value;
    updateMapAndKpi();
    renderW4W5Section();
  });

  document.getElementById('varSelectW1').addEventListener('change', (e) => {
    state.varW1 = e.target.value;
    renderW1Section();
  });

  document.getElementById('varSelectW2').addEventListener('change', (e) => {
    state.varW2 = e.target.value;
    renderW2W3Section();
  });

  document.getElementById('btnReshuffleEval').addEventListener('click', () => {
    state.evalSeed += 17;
    const vars = ['WT', 'SM', 'Rf', 'Temp'];
    const clamps = { WT: null, SM: 0, Rf: 0, Temp: null };
    vars.forEach((v) => {
      const arr = state.raw.map((r) => r[v]);
      state.evalResults[v] = PeatAnalysis.evaluateImputation(arr, clamps[v], state.evalSeed);
    });
    renderW2W3Section();
    updateMapAndKpi();
  });

  document.getElementById('windowNSelect').addEventListener('change', (e) => {
    state.windowN = Number(e.target.value);
    renderW4W5Section();
  });

  document.querySelectorAll('.filter-buttons .btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-buttons .btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.tableFilter = btn.dataset.filter;
      renderDataTable();
    });
  });

  // Bonus: Unggah CSV Sendiri
  document.getElementById('csvUploadInput').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const normalized = PeatAnalysis.normalizeDataset(results.data, results.meta.fields || []);
        if (normalized.length > 0) {
          runFullPipeline(normalized, `Unggahan Pengguna (${file.name})`, false);
        }
      },
    });
  });

  // Bonus: Ekspor Hasil ke CSV
  document.getElementById('btnExportCsv').addEventListener('click', () => {
    const wt = getActiveSeries('WT');
    const sm = getActiveSeries('SM');
    const rf = getActiveSeries('Rf');
    const temp = getActiveSeries('Temp');

    const exportRows = state.raw.map((r, i) => {
      const risk = PeatAnalysis.classifyRisk(wt[i], sm[i], rf[i]);
      return {
        No: i + 1,
        Tanggal: r.date,
        WT_Asli_m: r.WT ?? 'NA',
        WT_Imputasi_m: wt[i],
        SM_Imputasi_pct: sm[i],
        Rf_Imputasi_mm: rf[i],
        Temp_Imputasi_C: temp[i],
        Kelas_Risiko: risk.level,
        Rekomendasi_Tindakan: risk.shortAction,
      };
    });

    const csv = Papa.unparse(exportRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hasil_analisis_gambut_sabangau_H243600323.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  // Muat Dataset Otomatis dari data/sabangau.csv
  initMap();
  fetch('data/sabangau.csv')
    .then((res) => {
      if (!res.ok) throw new Error('File tidak ditemukan');
      return res.text();
    })
    .then((csvText) => {
      const parsed = Papa.parse(csvText, { header: true, skipEmptyLines: true });
      const normalized = PeatAnalysis.normalizeDataset(parsed.data, parsed.meta.fields || []);
      if (normalized.length > 0) {
        runFullPipeline(normalized, 'Dataset Resmi Sabangau (data/sabangau.csv)', false);
      } else {
        throw new Error('Dataset kosong');
      }
    })
    .catch(() => {
      const fallback = PeatAnalysis.generateFallbackSabangau192();
      runFullPipeline(fallback, 'Dataset Simulasi Sabangau', true);
    });
});