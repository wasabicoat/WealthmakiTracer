# WealthmakiTracer
เปิด index.html ด้วยเบราว์เซอร์รุ่นใหม่ แล้วเลือก “เปิด PDF” เพื่ออ่านรายงานธุรกรรม WealthMagik แบบข้อความที่มีคอลัมน์ตรงกับรูปแบบที่รองรับและยอดเริ่มต้นเป็นศูนย์ ไฟล์อยู่ในเครื่องเท่านั้น เมื่อโหลดหน้าใหม่ต้องเลือกไฟล์อีกครั้ง

เลือกวันที่ ค.ศ. เพื่อดูประวัติถึงวันนั้น วันที่ในตารางเป็น พ.ศ. ตัวกรองมีผลกับตาราง กดชื่อกองทุนเพื่อดูเงินแต่ละส่วน ใช้ FIFO ประมาณการตัดล็อตตามจำนวนหน่วย การขายสิ้นสุดที่เงินสด ไม่เชื่อมโยงกับการซื้อครั้งถัดไปโดยไม่มีหลักฐาน

## Build

Run `php build.php > index.html` with PHP 8. The generated standalone page runs on GitHub Pages without a PHP server. Publish main at /(root). Never commit personal statements.

The bundled PDF.js reader uses pdfjs-dist 4.10.38 (Apache 2.0, see vendor/PDF-LICENSE). To rebuild vendor/pdf.js install pdfjs-dist@4.10.38 and esbuild, then bundle the following entry with `esbuild entry.js --bundle --minify --format=iife --outfile=vendor/pdf.js`.

```js
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs'
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs'
globalThis.pdfjsWorker=worker
globalThis.loadPDF=getDocument
```
