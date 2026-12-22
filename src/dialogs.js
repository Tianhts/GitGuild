import { icon } from './icons.js';
import { AGENTS } from './agents.js';

const explanations = {
  profiler: 'Lizard membaca source secara statis. Hasilnya mencakup distribusi CCN, NLOC, bukti test/CI, serta stack dari manifes.',
  security_sentry: 'Memeriksa pola credential dan hygiene pada file saat ini. Hanya tipe, lokasi, dan penanda [REDACTED] yang masuk laporan; riwayat Git belum dipindai.',
  market_hunter: 'Menghitung kecocokan taksonomi teknologi pada snapshot bertanggal. Data demo ilustratif, bukan survei pasar aktual.',
  gap_analyst: 'Aturan memilih prioritas: keamanan, test, kompleksitas tinggi, CI, lalu evaluasi stack. Gemini opsional hanya membantu merumuskan misi.',
  mission_architect: 'Membuat MISSION_CHALLENGE.md berisi langkah, path yang sudah ada atau perlu dibuat, dan kriteria selesai. Output terpisah dari repo target.',
};

export const dialogs = `
<dialog id="audit-dialog" class="app-dialog audit-dialog" aria-labelledby="audit-title" aria-describedby="audit-description">
  <div class="dialog-heading">
    <h2 id="audit-title">Analisis repo</h2>
    <button type="button" class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button>
  </div>
  <p id="audit-description">Pilih URL GitHub publik atau file ZIP. Selesai diaudit, hasilnya langsung masuk ke kantor 3D.</p>
  <form id="audit-form" hidden>
    <fieldset id="audit-fields" class="audit-fields">
      <fieldset class="audit-sources">
        <legend class="sr-only">Sumber repo</legend>
        <label><input name="audit-source" value="github" id="audit-source-github" type="radio" checked />${icon('github', 16)}<span>URL GitHub</span></label>
        <label><input name="audit-source" value="zip" id="audit-source-zip" type="radio" />${icon('upload', 16)}<span>Upload ZIP</span></label>
      </fieldset>
      <label class="audit-field" id="audit-github-field" for="audit-repository">
        <span>URL repo GitHub publik</span>
        <input id="audit-repository" type="url" maxlength="300" placeholder="https://github.com/owner/repo" spellcheck="false" autocomplete="off" required />
      </label>
      <label class="audit-field" id="audit-zip-field" for="audit-zip" hidden>
        <span>File ZIP source code</span>
        <input id="audit-zip" type="file" accept=".zip,application/zip" aria-describedby="audit-zip-hint" disabled />
        <small id="audit-zip-hint"></small>
      </label>
      <label class="audit-confirm" for="audit-confirm"><input id="audit-confirm" type="checkbox" required /><span>Saya memiliki izin untuk menganalisis repo ini.</span></label>
      <button type="submit" class="button primary" id="audit-submit">${icon('play', 16)}<span>Mulai analisis</span></button>
    </fieldset>
  </form>
  <p id="audit-status" class="audit-status" role="status" hidden></p>
  <button type="button" id="audit-import-fallback" class="button secondary" hidden>${icon('upload', 16)}<span>Impor replay</span></button>
</dialog>
<dialog id="flow-dialog" class="app-dialog"><div class="dialog-heading"><div><span class="eyebrow">HOW IT WORKS</span><h2>Lima pekerja, satu alur.</h2></div><button class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button></div><p>Pipeline berjalan berurutan. Setiap pekerja menambahkan hasilnya ke state tervalidasi, lalu browser memutar ulang event.</p><ol class="workflow-list">${AGENTS.map((agent) => `<li><span class="workflow-icon ${agent.tone}">${icon(agent.icon)}</span><div><h3>0${agent.deskId} · ${agent.name}</h3><p>${explanations[agent.id]}</p></div></li>`).join('')}</ol><div class="dialog-callout">${icon('file', 21)}<p><strong>events.jsonl → kantor 3D + blueprint</strong><br>Identitas memakai agent_id. Replay versi tiga meja tetap dibaca; tahap baru yang belum ada ditandai tidak direkam.</p></div></dialog>
<dialog id="tools-dialog" class="app-dialog"><div class="dialog-heading"><div><span class="eyebrow">THE WORKBENCH</span><h2>Tools kerja tim.</h2></div><button class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button></div><p>Setiap pekerja mempunyai keluaran yang bisa diperiksa. Demo dapat dijalankan tanpa API key.</p><div class="tool-list"><div><span class="tool-dot teal"></span><div><strong>Three.js + GSAP + Vite</strong><p>Kantor IT, animasi kamera, label, dan replay file statis.</p></div><span class="tool-tag">Tersedia</span></div><div><span class="tool-dot teal"></span><div><strong>Python + Git + Lizard + Pydantic</strong><p>Audit, state bertipe, deteksi pola terbatas, dan blueprint deterministik.</p></div><span class="tool-tag">Backend</span></div><div><span class="tool-dot amber"></span><div><strong>Snapshot lowongan terkurasi</strong><p>Masukkan sumber, tanggal, dan metodologi. Data bawaan masih ilustratif.</p></div><span class="tool-tag pending">Perlu data</span></div><div><span class="tool-dot slate"></span><div><strong>Gitleaks atau pemindai riwayat lain</strong><p>Untuk pemeriksaan riwayat yang lebih luas. Sentry MVP hanya mencari pola dikenal di file saat ini.</p></div><span class="tool-tag optional">Opsional</span></div><div><span class="tool-dot slate"></span><div><strong>Gemini + google-genai</strong><p>Opsional untuk perumusan misi. Pilih model melalui konfigurasi backend dan periksa kuota proyek.</p></div><span class="tool-tag optional">Opsional</span></div></div></dialog>
<dialog id="settings-dialog" class="app-dialog settings-dialog"><div class="dialog-heading"><div><span class="eyebrow">MAKE IT YOURS</span><h2>Pengaturan workspace.</h2></div><button class="icon-button close-dialog" aria-label="Tutup">${icon('close')}</button></div><label class="setting-row" for="theme-select"><div><strong>Tema kantor</strong><p>Warna dashboard dan pencahayaan kantor mengikuti tema.</p></div><select id="theme-select"><option value="dark">Gelap</option><option value="light">Terang</option></select></label><label class="setting-row" for="quality-select"><div><strong>Kualitas render</strong><p>HD menambah ketajaman; hemat daya mengurangi beban render.</p></div><select id="quality-select"><option value="auto">Otomatis</option><option value="high">HD</option><option value="low">Hemat daya</option></select></label><label class="setting-row" for="follow-camera"><div><strong>Kamera mengikuti pipeline</strong><p>Fokus berpindah saat pekerja berikutnya mulai.</p></div><input type="checkbox" id="follow-camera" /></label><p class="settings-note">Geser untuk orbit, scroll untuk zoom, atau klik kartu pekerja untuk fokus. Tombol rumah mengembalikan tampilan awal.</p></dialog>`;
