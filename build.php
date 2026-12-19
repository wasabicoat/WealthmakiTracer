<?php
chdir(__DIR__);
function scriptSource($source) {
    return str_replace(["\r\n","\r"], "\n", $source);
}
$pdf = scriptSource(file_get_contents('vendor/pdf.js'));
$app = scriptSource(file_get_contents('app.js') . "\n" . file_get_contents('vault.js'));
function digest($source) {
    return "'sha256-" . base64_encode(hash('sha256', $source, true)) . "'";
}
$types=['SUB'=>'ซื้อใหม่','RED'=>'ขายคืน','SWIN'=>'สับเปลี่ยนเข้า','SWOUT'=>'สับเปลี่ยนออก'];
?>
<!doctype html>
<html lang="th">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src <?= digest($pdf) ?> <?= digest($app) ?>; base-uri 'none'; form-action 'none'">
<title>WealthMaki • เส้นทางเงินลงทุน</title>
<style><?php readfile('style.css') ?></style>
<header><nav><svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="11" fill="#55e0bc"/><path d="M7 12l6 13 5-10 5 10 6-15" stroke="#102940" stroke-width="3" fill="none" stroke-linejoin="round"/></svg> WealthMaki <small>TRACER</small>
<button hidden id="open">＋ เปิด PDF</button><input id="files" type="file" accept=".pdf,application/pdf" hidden></nav></header>
<main id="gate">
<section class="panel login">
<div class="over">WEALTHMAKI · PRIVATE</div>
<h1 id="heading">เข้าสู่ระบบ</h1>
<form id="login" method="post">
<label>ชื่อผู้ใช้<input id="user" required maxlength="64" autocomplete="username" autocapitalize="none"></label>
<label>รหัสผ่าน<input id="password" type="password" required maxlength="256" autocomplete="current-password"></label>
<label id="confirmLabel" hidden>ยืนยันรหัสผ่าน<input id="confirm" type="password" maxlength="256" autocomplete="new-password"></label>
<label class="check"><input id="remember" type="checkbox"> จำการเข้าสู่ระบบบนเครื่องนี้</label>
<div class="basis">เลือกเฉพาะเครื่องส่วนตัว คนที่ใช้เบราว์เซอร์นี้จะเปิดบัญชีที่จำไว้ได้โดยไม่ต้องใช้รหัสผ่าน</div>
<button class="primary" id="unlock">เข้าสู่ระบบ</button>
</form>
<button id="toggle" class="link">สร้างบัญชีใหม่</button>
<button id="restore" class="link">กู้คืนไฟล์สำรอง</button>
<input id="backupFile" type="file" accept=".wmbackup" hidden>
<div id="authMessage" role="alert"></div>
<div class="basis">ข้อมูลลงทุนเข้ารหัสและเก็บในเบราว์เซอร์นี้เท่านั้น ชื่อผู้ใช้ไม่ได้เข้ารหัส ไม่มีการส่ง PDF ขึ้นเซิร์ฟเวอร์ หากลืมรหัสผ่านจะกู้คืนด้วยไฟล์สำรองไม่ได้</div>
</section></main>
<main id="workspace" hidden>
<div class="line account"><span id="identity"></span><div><button id="backup">สำรองข้อมูล</button> <button id="logout">ออกจากระบบและลืมเครื่องนี้</button></div></div>
<div id="status" role="status"></div>
<section id="review" class="panel" hidden>
<h2>ตรวจสอบก่อนบันทึก</h2><div id="comparison"></div>
<button class="primary" id="save">บันทึกข้อมูลใหม่</button> <button id="cancel">ยกเลิก</button>
</section>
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
<footer>เก็บข้อมูลในเบราว์เซอร์นี้ • สำรองข้อมูลก่อนเปลี่ยนเครื่องหรือล้างข้อมูลเว็บไซต์</footer>
</main>
<script><?= $pdf ?></script><script><?= $app ?></script></html>
