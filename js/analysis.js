/**
 * js/analysis.js
 * Mesin Analisis Hidrologi & Peringatan Dini Kebakaran Gambut
 * Algoritma ditulis mandiri untuk memenuhi W1–W5 UAS Sistem Informasi Kehutanan.
 */

const PeatAnalysis = (() => {
  // 1. Pemetaan otomatis kolom CSV agar fleksibel terhadap format dosen
  function parseNumberOrNull(val) {
    if (val === null || val === undefined) return null;
    const str = String(val).trim();
    if (
      str === '' ||
      str.toLowerCase() === 'na' ||
      str.toLowerCase() === 'nan' ||
      str.toLowerCase() === 'null' ||
      str === '-'
    ) {
      return null;
    }
    const normalized = str.replace(',', '.');
    const num = Number(normalized);
    return Number.isFinite(num) ? num : null;
  }

  function detectColumnMap(headers) {
    const map = { date: null, WT: null, SM: null, Rf: null, Temp: null };
    headers.forEach((h) => {
      const low = h.toLowerCase().trim();
      if (!map.date && (low.includes('date') || low.includes('tgl') || low.includes('tanggal') || low.includes('waktu') || low === 'day' || low === 'hari')) {
        map.date = h;
      } else if (!map.WT && (low === 'wt' || low.includes('water') || low.includes('muka') || low.includes('tmat'))) {
        map.WT = h;
      } else if (!map.SM && (low === 'sm' || low.includes('soil') || low.includes('kelembap') || low.includes('moisture'))) {
        map.SM = h;
      } else if (!map.Rf && (low === 'rf' || low.includes('rain') || low.includes('curah') || low.includes('hujan') || low === 'precip')) {
        map.Rf = h;
      } else if (!map.Temp && (low === 'temp' || low.includes('suhu') || low.includes('temperat'))) {
        map.Temp = h;
      }
    });

    // Fallback posisi kolom standar jika header tidak deskriptif
    if (!map.date && headers[0]) map.date = headers[0];
    if (!map.WT && headers[1]) map.WT = headers[1];
    if (!map.SM && headers[2]) map.SM = headers[2];
    if (!map.Rf && headers[3]) map.Rf = headers[3];
    if (!map.Temp && headers[4]) map.Temp = headers[4];

    return map;
  }

  function normalizeDataset(rawRows, headers) {
    const colMap = detectColumnMap(headers);
    return rawRows
      .filter((r) => Object.values(r).some((v) => v !== null && String(v).trim() !== ''))
      .map((row, idx) => ({
        index: idx,
        date: row[colMap.date] ? String(row[colMap.date]).trim() : `Hari-${idx + 1}`,
        WT: parseNumberOrNull(row[colMap.WT]),
        SM: parseNumberOrNull(row[colMap.SM]),
        Rf: parseNumberOrNull(row[colMap.Rf]),
        Temp: parseNumberOrNull(row[colMap.Temp]),
      }));
  }

  // 2. W2 - Metode 1: Interpolasi Linier (Wajib)
  function imputeLinear(series, minClamp = null) {
    const n = series.length;
    const result = [...series];
    const knownIndices = [];

    for (let i = 0; i < n; i++) {
      if (result[i] !== null) knownIndices.push(i);
    }
    if (knownIndices.length === 0) return result.map(() => 0);

    // Isi bagian awal sebelum titik valid pertama
    const firstIdx = knownIndices[0];
    for (let i = 0; i < firstIdx; i++) {
      result[i] = result[firstIdx];
    }

    // Interpolasi linier di antara dua titik diketahui
    for (let k = 0; k < knownIndices.length - 1; k++) {
      const i0 = knownIndices[k];
      const i1 = knownIndices[k + 1];
      const y0 = result[i0];
      const y1 = result[i1];
      for (let i = i0 + 1; i < i1; i++) {
        const t = (i - i0) / (i1 - i0);
        let val = y0 + t * (y1 - y0);
        if (minClamp !== null && val < minClamp) val = minClamp;
        result[i] = Number(val.toFixed(4));
      }
    }

    // Isi bagian akhir setelah titik valid terakhir
    const lastIdx = knownIndices[knownIndices.length - 1];
    for (let i = lastIdx + 1; i < n; i++) {
      result[i] = result[lastIdx];
    }

    return result;
  }

  // 3. W2 - Metode 2: Natural Cubic Spline Interpolation
  function imputeCubicSpline(series, minClamp = null) {
    const n = series.length;
    const x = [];
    const y = [];

    for (let i = 0; i < n; i++) {
      if (series[i] !== null) {
        x.push(i);
        y.push(series[i]);
      }
    }

    const m = x.length;
    if (m < 3) return imputeLinear(series, minClamp);

    const h = new Array(m - 1);
    for (let i = 0; i < m - 1; i++) {
      h[i] = x[i + 1] - x[i];
    }

    // Sistem tridiagonal untuk turunan kedua M[0..m-1] (Natural boundary: M[0]=0, M[m-1]=0)
    const alpha = new Array(m).fill(0);
    for (let i = 1; i < m - 1; i++) {
      alpha[i] =
        (6 / h[i]) * (y[i + 1] - y[i]) -
        (6 / h[i - 1]) * (y[i] - y[i - 1]);
    }

    const l = new Array(m).fill(1);
    const mu = new Array(m).fill(0);
    const z = new Array(m).fill(0);

    for (let i = 1; i < m - 1; i++) {
      l[i] = 2 * (x[i + 1] - x[i - 1]) - h[i - 1] * mu[i - 1];
      mu[i] = h[i] / l[i];
      z[i] = (alpha[i] - h[i - 1] * z[i - 1]) / l[i];
    }

    const M = new Array(m).fill(0);
    for (let j = m - 2; j >= 1; j--) {
      M[j] = z[j] - mu[j] * M[j + 1];
    }

    const result = new Array(n);
    let seg = 0;
    for (let i = 0; i < n; i++) {
      if (series[i] !== null) {
        result[i] = series[i];
        continue;
      }
      if (i <= x[0]) {
        result[i] = y[0];
        continue;
      }
      if (i >= x[m - 1]) {
        result[i] = y[m - 1];
        continue;
      }
      while (seg < m - 2 && i > x[seg + 1]) {
        seg++;
      }
      const hk = h[seg];
      const A = (x[seg + 1] - i) / hk;
      const B = (i - x[seg]) / hk;
      let val =
        A * y[seg] +
        B * y[seg + 1] +
        (((A * A * A - A) * hk * hk) / 6) * M[seg] +
        (((B * B * B - B) * hk * hk) / 6) * M[seg + 1];

      if (minClamp !== null && val < minClamp) val = minClamp;
      result[i] = Number(val.toFixed(4));
    }

    return result;
  }

  // PRNG deterministik (Mulberry32) agar evaluasi 10% dapat direproduksi
  function createSeededRandom(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 4. W3 - Evaluasi Imputasi (Sembunyikan acak 10% data diketahui -> RMSE & MAPE)
  function evaluateImputation(series, minClamp = null, seed = 323) {
    const validInteriorIndices = [];
    for (let i = 1; i < series.length - 1; i++) {
      if (series[i] !== null) validInteriorIndices.push(i);
    }

    const rng = createSeededRandom(seed);
    const shuffled = [...validInteriorIndices].sort(() => rng() - 0.5);
    const testCount = Math.max(1, Math.round(validInteriorIndices.length * 0.1));
    const testIndices = shuffled.slice(0, testCount);

    const masked = [...series];
    testIndices.forEach((idx) => {
      masked[idx] = null;
    });

    const predLinear = imputeLinear(masked, minClamp);
    const predSpline = imputeCubicSpline(masked, minClamp);

    function calcMetrics(preds) {
      let sqErrSum = 0;
      let apeSum = 0;
      let apeCount = 0;

      testIndices.forEach((idx) => {
        const actual = series[idx];
        const pred = preds[idx];
        const err = actual - pred;
        sqErrSum += err * err;

        if (Math.abs(actual) > 1e-6) {
          apeSum += Math.abs(err / actual) * 100;
          apeCount++;
        }
      });

      const rmse = Math.sqrt(sqErrSum / testIndices.length);
      const mape = apeCount > 0 ? apeSum / apeCount : 0;
      return { rmse, mape };
    }

    const mLinear = calcMetrics(predLinear);
    const mSpline = calcMetrics(predSpline);
    const bestMethod = mLinear.rmse <= mSpline.rmse ? 'linear' : 'spline';

    return {
      testCount,
      rmseLinear: mLinear.rmse,
      mapeLinear: mLinear.mape,
      rmseSpline: mSpline.rmse,
      mapeSpline: mSpline.mape,
      bestMethod,
    };
  }

  // 5. W4 - Proyeksi Sederhana h = 4 langkah ke depan (Regresi Linier N titik terakhir)
  function forecastLinearTrend(series, windowN = 14, horizon = 4) {
    const n = series.length;
    const w = Math.min(windowN, n);
    const slice = series.slice(n - w);

    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;

    for (let i = 0; i < w; i++) {
      const x = i + 1;
      const y = slice[i];
      sumX += x;
      sumY += y;
      sumXY += x * y;
      sumXX += x * x;
    }

    const denom = w * sumXX - sumX * sumX;
    const slope = denom !== 0 ? (w * sumXY - sumX * sumY) / denom : 0;
    const intercept = (sumY - slope * sumX) / w;

    const forecasts = [];
    for (let h = 1; h <= horizon; h++) {
      const xFuture = w + h;
      const yPred = intercept + slope * xFuture;
      forecasts.push({
        step: h,
        value: Number(yPred.toFixed(4)),
      });
    }

    return { slope, intercept, windowUsed: w, forecasts };
  }

  // 6. W5 - Klasifikasi Risiko Kebakaran Gambut (Ambang Kritis WT -0,4 m PP No. 57/2016)
  function classifyRisk(wt, sm, rf) {
    if (wt < -0.60 || (wt < -0.40 && sm < 30 && rf === 0)) {
      return {
        level: 'Ekstrem',
        cssClass: 'risk-ekstrem',
        color: '#dc2626',
        shortAction: 'Siaga Darurat & Patroli Terpadu 24 Jam',
        fullAction:
          'Tetapkan status Siaga Darurat Kebakaran Gambut, tutup akses aktivitas warga di zona rawan, gelar patroli terpadu 24 jam, dan siagakan regu pemadaman dini.',
      };
    }
    if (wt < -0.40) {
      return {
        level: 'Tinggi',
        cssClass: 'risk-tinggi',
        color: '#ea580c',
        shortAction: 'Aktifkan Pompa Rewetting & Siaga Regu',
        fullAction:
          'Muka air tanah melampaui batas kritis PP No. 57 Tahun 2016 (-0,40 m). Siagakan regu Manggala Agni/MPA, operasikan pompa pembasahan (rewetting), dan keluarkan status Waspada.',
      };
    }
    if (wt < -0.25 || sm < 45) {
      return {
        level: 'Sedang',
        cssClass: 'risk-sedang',
        color: '#d97706',
        shortAction: 'Patroli 2x/Hari & Cek Sekat Kanal',
        fullAction:
          'Muka air tanah mendekati ambang kritis (-0,40 m). Tingkatkan frekuensi patroli lapangan menjadi 2 kali sehari dan periksa kerapatan penutupan sekat kanal.',
      };
    }
    return {
      level: 'Rendah',
      cssClass: 'risk-rendah',
      color: '#16a34a',
      shortAction: 'Pemantauan Rutin & Perawatan Sekat Kanal',
      fullAction:
        'Kondisi gambut basah dan aman di atas ambang -0,40 m. Pertahankan pemantauan sensor harian dan perawatan berkala pintu air sekat kanal.',
    };
  }

  // Dataset cadangan realistis 192 hari jika file CSV dosen belum diletakkan di folder data/
  function generateFallbackSabangau192() {
    const rows = [];
    const start = new Date('2025-05-01');
    const rng = createSeededRandom(2026323);

    for (let i = 0; i < 192; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = d.toISOString().slice(0, 10);

      // Pola musiman basah -> kemarau -> basah khas gambut Sabangau
      const seasonal = Math.sin((i / 192) * Math.PI);
      const noise = (rng() - 0.5) * 0.06;
      let wt = Number((-0.15 - 0.55 * seasonal + noise).toFixed(3));
      let rf = rng() < (0.45 - 0.35 * seasonal) ? Number((rng() * 28).toFixed(1)) : 0;
      if (rf > 10) wt = Number((wt + 0.04).toFixed(3));

      let sm = Number(Math.min(78, Math.max(22, 62 - 34 * seasonal + (rng() - 0.5) * 4)).toFixed(1));
      let temp = Number((28.2 + 4.3 * seasonal + (rng() - 0.5) * 1.2).toFixed(1));

      // Sisipkan kekosongan sensor alami (~12%)
      if (i > 3 && i < 188) {
        if (rng() < 0.12) wt = null;
        if (rng() < 0.10) sm = null;
        if (rng() < 0.08) rf = null;
        if (rng() < 0.09) temp = null;
      }

      rows.push({ index: i, date: dateStr, WT: wt, SM: sm, Rf: rf, Temp: temp });
    }
    return rows;
  }

  return {
    normalizeDataset,
    imputeLinear,
    imputeCubicSpline,
    evaluateImputation,
    forecastLinearTrend,
    classifyRisk,
    generateFallbackSabangau192,
  };
})();