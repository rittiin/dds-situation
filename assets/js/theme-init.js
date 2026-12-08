// ใช้ธีมที่ผู้ใช้เลือกไว้ก่อนวาดหน้า กันหน้าจอกระพริบ (แยกไฟล์ เพราะ CSP ห้ามสคริปต์ในหน้า HTML)
try {
  var t = localStorage.getItem('dds-theme');
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
} catch (e) { /* ไม่มีที่เก็บ ใช้ธีมตามเครื่อง */ }
