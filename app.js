/**
 * ====================================================
 *  تحويل PDF — app.js
 *  منطق تحويل الصور إلى PDF بالكامل
 * ====================================================
 *
 *  المتطلبات:
 *    - مكتبة jsPDF محمّلة قبل هذا الملف:
 *      <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
 *
 *  عناصر HTML المطلوبة (IDs):
 *    dropArea         — منطقة السحب والإفلات
 *    fileInput        — حقل رفع الملفات (input type=file)
 *    imagesGrid       — شبكة عرض الصور
 *    img-count        — عداد الصور
 *    pageSize         — select حجم الصفحة  (a4 | a3 | letter | fit)
 *    orientation      — select الاتجاه     (auto | portrait | landscape)
 *    margin           — select الهامش      (0 | 10 | 20 | 40)
 *    convertBtn       — زر التحويل
 *    progressBar      — شريط التقدم (div)
 *    progress-pct     — نص النسبة المئوية
 *    progress-text    — نص الحالة
 *    successMsg       — رسالة النجاح
 *    downloadBtn      — زر التنزيل
 *    preview-section  — قسم المعاينة
 *    convert-section  — قسم التحويل
 *    progress-section — قسم شريط التقدم
 *    success-section  — قسم النجاح
 * ====================================================
 */

'use strict';

/* ─────────────────────────────────────────────────
   الحالة العامة
───────────────────────────────────────────────── */
let images  = [];   // مصفوفة الصور المحمّلة  { src, name, file }
let pdfBlob = null; // آخر PDF تم إنشاؤه

/* ─────────────────────────────────────────────────
   التهيئة عند تحميل الصفحة
───────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  initDropZone();
  initFileInput();
});

/* ─────────────────────────────────────────────────
   1. منطقة السحب والإفلات
───────────────────────────────────────────────── */
function initDropZone() {
  const dropArea = document.getElementById('dropArea');
  if (!dropArea) return;

  // فتح مربع اختيار الملفات عند الضغط
  dropArea.addEventListener('click', () => {
    document.getElementById('fileInput').click();
  });

  // منع السلوك الافتراضي للمتصفح
  dropArea.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropArea.classList.add('dragging');
  });

  dropArea.addEventListener('dragleave', () => {
    dropArea.classList.remove('dragging');
  });

  // استقبال الملفات الملقاة
  dropArea.addEventListener('drop', (e) => {
    e.preventDefault();
    dropArea.classList.remove('dragging');
    const files = Array.from(e.dataTransfer.files).filter(f =>
      f.type.startsWith('image/')
    );
    handleFiles(files);
  });
}

/* ─────────────────────────────────────────────────
   2. حقل رفع الملفات
───────────────────────────────────────────────── */
function initFileInput() {
  const input = document.getElementById('fileInput');
  if (!input) return;

  input.addEventListener('change', (e) => {
    handleFiles(Array.from(e.target.files));
    e.target.value = ''; // السماح باختيار نفس الملف مجدداً
  });
}

/* ─────────────────────────────────────────────────
   3. معالجة الملفات المختارة
───────────────────────────────────────────────── */
function handleFiles(files) {
  if (!files.length) return;

  const promises = files.map(f => new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve({
      src:  e.target.result,
      name: f.name,
      file: f
    });
    reader.readAsDataURL(f);
  }));

  Promise.all(promises).then((results) => {
    images.push(...results);
    renderPreview();
  });
}

/* ─────────────────────────────────────────────────
   4. رسم شبكة المعاينة
───────────────────────────────────────────────── */
function renderPreview() {
  const grid = document.getElementById('imagesGrid');
  grid.innerHTML = '';

  images.forEach((img, i) => {
    const card = document.createElement('div');
    card.className = 'img-card';
    card.innerHTML = `
      <img src="${img.src}" alt="${img.name}" />
      <button class="img-remove" onclick="removeImg(${i})">×</button>
      <div class="img-num">${i + 1}</div>
    `;
    grid.appendChild(card);
  });

  // تحديث العداد
  document.getElementById('img-count').textContent = images.length;

  // إظهار / إخفاء الأقسام
  show('preview-section',  images.length > 0);
  show('convert-section',  images.length > 0);
  show('success-section',  false);
  show('progress-section', false);
}

/* ─────────────────────────────────────────────────
   5. حذف صورة بعينها
───────────────────────────────────────────────── */
function removeImg(index) {
  images.splice(index, 1);
  renderPreview();
}

/* ─────────────────────────────────────────────────
   6. مسح الكل وبدء من جديد
───────────────────────────────────────────────── */
function clearAll() {
  images  = [];
  pdfBlob = null;
  renderPreview();
  show('success-section', false);
}

/* ─────────────────────────────────────────────────
   7. التحويل الرئيسي: صور → PDF
───────────────────────────────────────────────── */
async function convertToPDF() {
  if (!images.length) return;

  // قراءة إعدادات المستخدم
  const pageSize   = document.getElementById('pageSize').value;
  const orientPref = document.getElementById('orientation').value;
  const margin     = parseInt(document.getElementById('margin').value, 10);

  // تعطيل زر التحويل وإظهار شريط التقدم
  const btn = document.getElementById('convertBtn');
  btn.disabled = true;
  show('convert-section',  false);
  show('success-section',  false);
  show('progress-section', true);

  try {
    let pdf = null;

    for (let i = 0; i < images.length; i++) {
      // تحديث شريط التقدم
      updateProgress(i, images.length);
      await delay(30); // إتاحة الفرصة للمتصفح يرسم التحديث

      const imgData = images[i].src;
      const imgEl   = await loadImage(imgData);
      const iw      = imgEl.naturalWidth;
      const ih      = imgEl.naturalHeight;

      // تحديد الاتجاه
      let orient;
      if (orientPref === 'auto') orient = (iw >= ih) ? 'landscape' : 'portrait';
      else orient = orientPref;

      // حساب أبعاد الصفحة بالنقاط (pt)
      let pw, ph;
      if (pageSize === 'fit') {
        // الصفحة تطابق حجم الصورة + الهوامش
        pw = iw + margin * 2;
        ph = ih + margin * 2;
        orient = 'portrait';
      } else {
        const stdSizes = {
          a4:     [595.28, 841.89],
          a3:     [841.89, 1190.55],
          letter: [612, 792]
        };
        [pw, ph] = stdSizes[pageSize] || stdSizes.a4;
        if (orient === 'landscape') [pw, ph] = [ph, pw];
      }

      // إنشاء مستند PDF أو إضافة صفحة جديدة
      const jsPDFFormat = (pageSize === 'fit') ? [pw, ph] : pageSize;
      const jsPDFOrient = (orient === 'landscape') ? 'l' : 'p';

      if (!pdf) {
        pdf = new window.jspdf.jsPDF({
          orientation: jsPDFOrient,
          unit:        'pt',
          format:      jsPDFFormat
        });
      } else {
        pdf.addPage(jsPDFFormat, jsPDFOrient);
      }

      // حساب موضع وحجم الصورة داخل الصفحة (مع الحفاظ على النسبة)
      const usableW = pw - margin * 2;
      const usableH = ph - margin * 2;
      const scale   = Math.min(usableW / iw, usableH / ih);
      const fw      = iw * scale;
      const fh      = ih * scale;
      const x       = margin + (usableW - fw) / 2;
      const y       = margin + (usableH - fh) / 2;

      // تحديد صيغة الصورة
      const fmt = detectFormat(imgData);

      pdf.addImage(imgData, fmt, x, y, fw, fh);
    }

    // إنهاء شريط التقدم
    updateProgress(images.length, images.length);
    await delay(300);

    // حفظ الـ Blob وإعداد زر التنزيل
    pdfBlob = pdf.output('blob');
    const url = URL.createObjectURL(pdfBlob);

    document.getElementById('downloadBtn').onclick = () => {
      const a    = document.createElement('a');
      a.href     = url;
      a.download = 'تحويل-pdf.pdf';
      a.click();
    };

    document.getElementById('successMsg').textContent =
      `تم تحويل ${images.length} صورة بنجاح ✨`;

    show('progress-section', false);
    show('success-section',  true);

  } catch (err) {
    console.error('[تحويل PDF] خطأ:', err);
    alert('حدث خطأ أثناء التحويل. يرجى المحاولة مرة أخرى.');
    show('progress-section', false);
    show('convert-section',  true);
  }

  btn.disabled = false;
}

/* ─────────────────────────────────────────────────
   دوال مساعدة
───────────────────────────────────────────────── */

/** تحديث شريط التقدم */
function updateProgress(done, total) {
  const pct = Math.round((done / total) * 100);
  document.getElementById('progressBar').style.width    = pct + '%';
  document.getElementById('progress-pct').textContent   = pct + '%';
  document.getElementById('progress-text').textContent  =
    done < total
      ? `جارٍ معالجة الصورة ${done + 1} من ${total}...`
      : 'جارٍ إنشاء الملف...';
}

/** تحميل عنصر صورة من Base64 */
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img   = new Image();
    img.onload  = () => resolve(img);
    img.onerror = reject;
    img.src     = src;
  });
}

/** كشف صيغة الصورة من Base64 */
function detectFormat(dataUrl) {
  if (dataUrl.includes('image/png'))  return 'PNG';
  if (dataUrl.includes('image/webp')) return 'WEBP';
  return 'JPEG';
}

/** إظهار أو إخفاء عنصر */
function show(id, visible) {
  const el = document.getElementById(id);
  if (el) el.style.display = visible ? 'block' : 'none';
}

/** تأخير بسيط (ms) */
function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}
