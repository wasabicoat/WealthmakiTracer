# WealthmakiTracer
เปิดผ่าน HTTPS หรือ localhost สร้างบัญชีและตั้งรหัสผ่านอย่างน้อย 12 ตัวอักษร เลือก “เปิด PDF” เพื่ออ่านรายงาน WealthMagik แบบข้อความครั้งแรกจากยอดศูนย์ ตรวจรายการแล้วกดบันทึก ครั้งถัดไปนำเข้ารายงานเต็มหรือรายงานต่อเนื่องที่ยอดหน่วยตรงกันได้ ระบบตรวจรายการซ้ำตามกองทุน วันที่ ธุรกรรม ยอดเงิน หน่วย ราคา ยอดคงเหลือ กองทุนคู่และกำไรขาดทุน หากยอดขัดกันจะหยุดให้ตรวจสอบ

ข้อมูลลงทุนเข้ารหัส AES-GCM ใน IndexedDB ด้วยกุญแจจาก PBKDF2-SHA256 ชื่อผู้ใช้เป็นข้อความปกติ หน้าเว็บสาธารณะไม่มีบัญชีส่วนกลางและไม่มีการซิงก์ข้ามเครื่อง เว็บอื่นที่ใช้ origin เดียวกันเข้าถึงพื้นที่เก็บข้อมูลเดียวกันได้ อย่าเลือกจำการเข้าสู่ระบบบนอุปกรณ์ร่วม การจำเครื่องเก็บกุญแจไว้ให้เบราว์เซอร์ใช้ได้โดยกรอกเฉพาะชื่อผู้ใช้ กดออกจากระบบเพื่อลบกุญแจที่จำไว้

สำรองไฟล์ .wmbackup หลังบันทึก ใช้รหัสผ่านเดิมกู้คืนจากหน้าล็อกอินในเบราว์เซอร์ที่ไม่มีบัญชีชื่อนั้น การล้างข้อมูลเว็บไซต์หรือปิดโหมดส่วนตัวอาจทำให้ข้อมูลสูญหาย ไม่มีบริการรีเซ็ตรหัสผ่าน

เลือกวันที่ ค.ศ. เพื่อดูประวัติถึงวันนั้น วันที่ในตารางเป็น พ.ศ. ตัวกรองมีผลกับตาราง กดชื่อกองทุนเพื่อดูเงินแต่ละส่วน ใช้ FIFO ประมาณการตัดล็อตตามจำนวนหน่วย การขายสิ้นสุดที่เงินสด ไม่เชื่อมโยงกับการซื้อครั้งถัดไปโดยไม่มีหลักฐาน

## Build

Run `php build.php > index.html` with PHP 8. The generated standalone page runs on GitHub Pages without a PHP server. Publish gh-pages at /(root). Never commit personal statements.

The bundled PDF.js reader uses pdfjs-dist 4.10.38 (Apache 2.0, see vendor/PDF-LICENSE). To rebuild vendor/pdf.js install pdfjs-dist@4.10.38 and esbuild, then bundle the following entry with `esbuild entry.js --bundle --minify --format=iife --outfile=vendor/pdf.js`.

```js
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
globalThis.pdfjsWorker=worker
globalThis.loadPDF=getDocument
```

Run the browser checks with Python Playwright and Chromium via `python tests/profiles.py` while serving this directory with `python -m http.server 8432 --bind 127.0.0.1`.

## ประวัติการใช้งาน

เก็บประวัติของแต่ละบัญชีใน IndexedDB ของเบราว์เซอร์เดิม แยกจากไฟล์สำรอง รายละเอียดเหตุการณ์เข้ารหัสด้วย AES-GCM ยกเว้นเวลาและเวลายืนยันตัวตนล้มเหลวของบัญชีที่มีอยู่ (สูงสุด 100 ครั้ง) จำกัดรวม 1,000 รายการและย้อนหลัง 90 วันโดยตัดรายการเก่าเมื่อใช้งาน ประวัติในเครื่องอาจถูกลบหรือย้อนกลับได้ ไม่มีระบบตรวจสอบส่วนกลางหรือการรับรองตำแหน่ง

ผู้ใช้เลือกอนุญาตแยกกันสำหรับแต่ละรอบได้ หลังยืนยันตัวตนสำเร็จ เว็บติดต่อ ipapi.co/json/ เฉพาะเมื่อยินยอมให้บันทึก IP และใช้ Geolocation API เฉพาะเมื่อยินยอมให้ใช้พิกัด ข้อมูลดังกล่าวอ้างอิงตอนเข้าใช้งาน ถอนความยินยอมสำหรับเหตุการณ์ถัดไปได้ที่หน้าประวัติ การเปิดหน้าเว็บอยู่ภายใต้นโยบายโฮสต์ GitHub Pages ด้วย

Run `python tests/audit.py` against the same local test server to verify consent with mocked location responses.
