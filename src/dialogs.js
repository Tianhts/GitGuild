import { icon } from './icons.js';
import { AGENTS } from './agents.js';

const explanations = {
  profiler: 'CLI Rust membaca kode secara statis dan menghitung NLOC, estimasi CCN, bukti test dan CI, serta stack dari manifes.',
  security_sentry: 'Memeriksa pola credential dan hygiene pada file saat ini. Hanya tipe, lokasi, dan penanda [REDACTED] yang masuk laporan; riwayat Git belum dipindai.',
  market_hunter: 'Menghitung kecocokan taksonomi teknologi pada snapshot bertanggal. Data demo ilustratif, bukan survei pasar aktual.',
  gap_analyst: 'Aturan menentukan prioritas dari bukti audit. Jika diaktifkan, Gemini dapat menambahkan ringkasan dari indikator audit.',
  mission_architect: 'Membuat MISSION_CHALLENGE.md berisi langkah, path yang sudah ada atau perlu dibuat, dan kriteria selesai. Output terpisah dari repo target.',
};

export const dialogs = `
<dialog id="audit-dialog" class="app-dialog audit-dialog" aria-labelledby="audit-title" aria-describedby="audit-description">
  <div class="dialog-heading">
    <h2 id="audit-title">Analisis repo</h2>
    <button type="button" class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button>
  </div>
  <p id="audit-description">GitGuild mengaudit snapshot branch default repo GitHub publik dan memuat hasilnya ke kantor 3D.</p>
  <p class="audit-target" id="audit-target"></p>
  <form id="audit-form" hidden>
    <fieldset id="audit-fields" class="audit-fields">
      <label class="audit-confirm" for="audit-confirm"><input id="audit-confirm" type="checkbox" required /><span>Saya memiliki izin untuk menganalisis repo ini.</span></label>
      <div class="audit-mode">
        <p id="audit-mode"></p>
        <label class="audit-confirm" id="audit-ai-option" for="audit-use-ai" hidden><input id="audit-use-ai" type="checkbox" disabled /><span>Ringkasan Gemini</span></label>
        <small id="audit-ai-help" hidden>Gemini merangkum indikator audit. Aturan audit menentukan prioritas dan blueprint.</small>
      </div>
      <button type="submit" class="button primary" id="audit-submit">${icon('play', 16)}<span>Mulai analisis</span></button>
    </fieldset>
  </form>
  <p id="audit-status" class="audit-status" role="status" hidden></p>
  <button type="button" id="audit-import-fallback" class="button secondary" hidden>${icon('upload', 16)}<span>Impor replay</span></button>
</dialog>
<dialog id="flow-dialog" class="app-dialog"><div class="dialog-heading"><div><span class="eyebrow">HOW IT WORKS</span><h2>Lima pekerja, satu alur.</h2></div><button class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button></div><p>Pipeline berjalan berurutan. Setiap pekerja menambahkan hasilnya ke state tervalidasi, lalu browser memutar ulang event.</p><ol class="workflow-list">${AGENTS.map((agent) => `<li><span class="workflow-icon ${agent.tone}">${icon(agent.icon)}</span><div><h3>0${agent.deskId} · ${agent.name}</h3><p>${explanations[agent.id]}</p></div></li>`).join('')}</ol><div class="dialog-callout">${icon('file', 21)}<p><strong>events.jsonl → kantor 3D + blueprint</strong><br>Identitas memakai agent_id. Replay versi tiga meja tetap dibaca; tahap baru yang belum ada ditandai tidak direkam.</p></div></dialog>
<dialog id="tools-dialog" class="app-dialog"><div class="dialog-heading"><div><span class="eyebrow">THE WORKBENCH</span><h2>Tools kerja tim.</h2></div><button class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button></div><p>Setiap pekerja mempunyai keluaran yang bisa diperiksa. Demo dapat dijalankan tanpa API key.</p><div class="tool-list"><div><span class="tool-dot teal"></span><div><strong>Three.js + GSAP + Vite</strong><p>Kantor IT, animasi kamera, label, dan replay file statis.</p></div><span class="tool-tag">Tersedia</span></div><div><span class="tool-dot teal"></span><div><strong>Rust + Cargo</strong><p>Audit statis, deteksi pola credential, dan blueprint berbasis aturan.</p></div><span class="tool-tag">Backend</span></div><div><span class="tool-dot amber"></span><div><strong>Snapshot lowongan terkurasi</strong><p>Masukkan sumber, tanggal, dan metodologi. Data bawaan masih ilustratif.</p></div><span class="tool-tag pending">Perlu data</span></div><div><span class="tool-dot slate"></span><div><strong>Gitleaks atau pemindai riwayat lain</strong><p>Untuk pemeriksaan riwayat yang lebih luas. Sentry memeriksa pola yang dikenal pada file saat ini.</p></div><span class="tool-tag optional">Opsional</span></div><div><span class="tool-dot slate"></span><div><strong>Gemini</strong><p>Server lokal dapat meminta ringkasan dari indikator audit saat API key tersedia dan opsi dipilih.</p></div><span class="tool-tag optional">Opsional</span></div></div></dialog>
<dialog id="settings-dialog" class="app-dialog settings-dialog"><div class="dialog-heading"><div><span class="eyebrow">MAKE IT YOURS</span><h2>Pengaturan workspace.</h2></div><button class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button></div><label class="setting-row" for="theme-select"><div><strong>Tema kantor</strong><p>Warna dashboard dan pencahayaan kantor mengikuti tema.</p></div><select id="theme-select"><option value="dark">Gelap</option><option value="light">Terang</option></select></label><label class="setting-row" for="quality-select"><div><strong>Kualitas render</strong><p>HD menambah ketajaman; hemat daya mengurangi beban render.</p></div><select id="quality-select"><option value="auto">Otomatis</option><option value="high">HD</option><option value="low">Hemat daya</option></select></label><label class="setting-row" for="follow-camera"><div><strong>Kamera mengikuti pipeline</strong><p>Fokus berpindah saat pekerja berikutnya mulai.</p></div><input type="checkbox" id="follow-camera" /></label><p class="settings-note">Geser untuk orbit, scroll untuk zoom, atau klik kartu pekerja untuk fokus. Tombol rumah mengembalikan tampilan awal.</p></dialog>`;
