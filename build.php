<?php
chdir(__DIR__);
$types=['SUB'=>'ซื้อใหม่','RED'=>'ขายคืน','SWIN'=>'สับเปลี่ยนเข้า','SWOUT'=>'สับเปลี่ยนออก'];
?>
<!doctype html>
<html lang="th">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>WealthMaki • เส้นทางเงินลงทุน</title>
<style><?php readfile('style.css') ?></style>
<header><nav><svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="11" fill="#55e0bc"/><path d="M7 12l6 13 5-10 5 10 6-15" stroke="#102940" stroke-width="3" fill="none" stroke-linejoin="round"/></svg> WealthMaki <small>TRACER</small>
<button id="open">＋ เปิด PDF</button><input id="files" type="file" accept=".pdf,application/pdf" hidden></nav></header>
<main>
<div class="line"><div><div class="over">INVESTMENT TRACE</div><h1>เส้นทางเงินลงทุน</h1></div>
<label>ดูถึงวันที่ (ค.ศ.) <input type="date" id="until"> <button id="latest">ล่าสุด</button></label></div>
<p id="notice" role="status"></p>
<section class="panel" id="profit" aria-label="กำไรขาดทุน"></section>
<section class="panel"><div class="line"><h2>กำไรจากเงินซื้อครั้งแรก</h2><select id="originType" aria-label="ประเภทกองทุนต้นทาง"></select></div><div id="origins"></div></section>
<div class="basis">ยอดธุรกรรมทั้งพอร์ตถึงวันที่เลือก · ตัวกรองประเภทใช้กับเงินซื้อต้นทางและตารางประวัติ</div>
<div id="cards">
<?php foreach($types as $key=>$label): ?>
<article class="<?= $key ?>"><span><?= $label ?></span><small><?= $key ?></small><strong></strong><div></div></article>
<?php endforeach ?>
</div>
<section class="panel" id="trace" tabindex="-1">
<div class="line"><h2>ที่มาและปลายทาง</h2><span id="hint"></span></div>
<div id="paths"></div>
<details><summary>วิธีอ่านเส้นทางและข้อจำกัด</summary>
ยอดด้านบนรวมทุกกองทุนถึงวันที่เลือก เงินสับเปลี่ยนเข้าและออกเป็นเงินก้อนเดียวกันคนละฝั่ง
จับคู่เมื่อชื่อกองทุนตรงกันทั้งสองฝั่ง ยอดเท่ากัน และรับเข้าหลังวันออกหรือวันเดียวกัน
กรณีมีหลายล็อต ระบบประมาณด้วย FIFO โดยตัดหน่วยเก่าก่อนและแบ่งยอดตามสัดส่วนหน่วย
ตัวเลขกำไรขาดทุนเป็นยอดของทั้งรายการตาม PDF ไม่ใช่ผลตอบแทนแยกล็อต
การขายคืนสิ้นสุดที่เงินสด เพราะรายงานไม่ได้ระบุว่านำเงินนั้นไปซื้ออะไรต่อ
ยอดคงเหลือเป็นจำนวนหน่วยหลังทำรายการ ไม่มีการประเมินราคาตลาดย้อนหลัง</details>
</section>
<section class="panel"><div class="line"><h2>ประวัติรายการ <span id="count"></span></h2>
<div class="filters"><input type="search" id="query" placeholder="ค้นหาชื่อย่อหรือชื่อเต็ม" aria-label="ค้นหาชื่อย่อหรือชื่อเต็ม">
<select id="category" aria-label="ประเภทกองทุน"></select>
<select id="year" aria-label="ปี"></select>
<select id="kind" aria-label="ธุรกรรม"><option value="">ทุกธุรกรรม</option>
<?php foreach($types as $key=>$label): ?><option value="<?= $key ?>"><?= $label ?></option><?php endforeach ?>
</select><button id="reset">ล้างตัวกรอง</button></div></div>
<div class="scroll"><table><thead><tr><th><button id="order">วันที่ ↓</button></th><th>กองทุน · กดดูเส้นทาง</th><th>ธุรกรรม</th><th>จำนวนหน่วย</th><th>NAV</th><th>มูลค่า (บาท)</th></tr></thead><tbody></tbody></table></div></section>
<footer>อ่าน PDF บนอุปกรณ์นี้เท่านั้น • โหลดหน้าใหม่เพื่อล้างข้อมูล <button id="clear">ล้างข้อมูลทันที</button></footer>
</main>
<script><?php readfile('vendor/pdf.js') ?>

</script><script><?php readfile('app.js') ?></script></html>
