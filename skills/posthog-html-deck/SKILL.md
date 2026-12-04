---
name: posthog-html-deck
description: >-
  Build a presentation as one self-contained HTML file in the PostHog style.
  People can scroll it like a doc and share it, or press P to present it full screen.
  Use when someone asks for a deck, slides, a talk, or a report they will present,
  or wants to turn a PDF, a Google Slides export, or notes into a presentation.
---

# PostHog HTML deck

One HTML file, with no network calls. Scroll it like a doc, or press P to present it. Every image and font is inside the file, so it works offline and survives Slack.

## Before you build

1. **Read the source.** For a PDF, read every page. Find the one point of the talk. If you can't find it, ask.
2. **Ask the questions that change the output**, and only those:
   - How much can you change the copy? Verbatim, a light edit, or a rewrite.
   - What goes with each example? A plain link, or a card with the page's image and title.
   - Is there an extra at the end, such as a prompt or a skill to copy?
3. **Plan one slide per idea.** A title slide, the content slides, then any extras.

## Copy

- Load the no-slop skill from the PostHog skill store and apply it to every word: `call skill-get {"skill_name": "no-slop"}`. Fetch it again with `"body_offset": 8000` for the rest of the body. Do this for the first draft and again for the final copy.
- Keep the speaker's voice. Make the minimum effective edit. Jokes, opinions, and asides stay.
- Sentence case headings, American English, the Oxford comma, and no em dashes in short copy.
- No eyebrows, kickers, or number badges above headings. Each slide is a heading, a lead, and the body.
- Put detail that the presenter does not need on screen into `<details>` blocks. "Expand all" opens them, and print opens them too.
- Put every example in a collapsed `<details>` box with a short summary such as "Example at PostHog". The speaker makes the point first, then opens the box to show the proof. Do not put the example's title in the summary, because that gives it away.
- Use "we" for a team deck and "I" for a personal talk. Do not mix them.

## Assets

- **Brand assets come from `@posthog/brand`** (the package behind brand.posthog.com). Never copy them from other pages or old files. Get the tarball without a project install: `curl -sL https://registry.npmjs.org/@posthog/brand/-/brand-<version>.tgz | tar -xz`. Get the version from `https://registry.npmjs.org/@posthog/brand/latest`.
- Fonts: `package/dist/fonts/RoundHog-Medium.woff2`, `RoundHog-Medium-Italic.woff2`, and `RoundHog-Bold.woff2`.
- Hogs: `package/dist/generated/hoggies/png/<name>.png`, 1000×1000. Put them on one contact sheet (`magick montage`) and look at them before you choose. Pick a hog that acts out the slide's idea.
- **Article examples:** fetch the live page and read `og:title` and `og:image`. If the image does not return 200, use `featuredImage` from the post's frontmatter in `contents/`, and tell the user that the page has a broken OG image.
- **Images in a PDF:** `pdfimages -list file.pdf`, then `pdfimages -png -f <page> -l <page>`.
- **Keep the file small.** Resize hogs to 420 px PNG and photos to 800 px JPEG at quality 80. Embed each image one time as base64 in the `IMG` map, and refer to it with `<img data-k="key">`. Aim for less than 5 MB.

## Build

- Write a small `build.py` next to the assets. It reads the skeleton below, fills the `{{…}}` placeholders, and writes the HTML. Change the builder and run it again. Never edit the output file by hand.
- Each slide is `<header class="slide">` or `<section class="slide">`. Add layout for the deck in `{{EXTRA_CSS}}`.
- The skeleton already has:
  - **Present mode.** P or the Present button. Full screen, one slide per screen, arrow keys, Space, and PageUp/PageDown move, Esc leaves, and a counter shows "n / N".
  - **Reset.** R or the Reset button reloads the deck at the top, so animations start again.
  - **Boxes.** E opens or closes every `<details>` box on the current slide, so the speaker can show an example without the mouse.
  - **Lightbox.** A click on any `img.zoom` opens it. The arrow keys move through the images on the same slide. Esc closes it and stays on the slide.
  - **Copy and download buttons.** `<button class="btn" data-copy="id">` copies the text of the element with that id. `data-download="id" data-name="file.md"` saves it as a file.
- **Style.** Background `#EEEFE9`, text `#151515`, RoundHog 500 and 800. Cards are white with a 2 px `#151515` border and a hard `4px 4px 0` shadow. Accents: `#F7A501` (yellow), `#F54E00` (orange), and `#1D4AFF` (blue). Use only these colors.
- **Compose for the eye.** The skeleton sets `text-wrap: pretty` on body text and `balance` on headings. Then fix any one-word last line that is still left.
- **Share card.** Render a 1200×630 OG image from a small HTML page in the deck style, and check it at 380 px wide. Put `og:title`, `og:description`, `og:image`, `og:image:alt`, and `twitter:card` tags in `{{HEAD}}`. `og:image` must be an absolute `https://` URL, because previews do not read embedded images. Ask where the deck will be hosted.
- Links in the deck open in a new tab (`target="_blank"`), so a click while you present does not lose the deck.

## Check

- Take a screenshot of every slide in Present mode at 1440×900, and of the page at 720 px wide. Use headless Chrome through Puppeteer: add the `present` class to `<html>`, scroll each slide into view, and capture it. Look at every screenshot. Fix overlaps, clipped text, slides taller than the screen, and one-word last lines.
- Run no-slop again on the final copy.
- Open the file in the browser and give the user the path. Report what you changed in the copy, and anything broken that you found on the way.

## Skeleton

Fill these placeholders: `{{TITLE}}`, `{{HEAD}}` (meta tags), `{{FONT_500}}`, `{{FONT_500I}}`, and `{{FONT_800}}` (base64 woff2), `{{EXTRA_CSS}}`, `{{SLIDES}}`, and `{{IMG}}` (a JSON object of key to data URL).

```html
<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{TITLE}}</title>
{{HEAD}}<style>
@font-face{font-family:RoundHog;src:url(data:font/woff2;base64,{{FONT_500}}) format("woff2");font-weight:500}
@font-face{font-family:RoundHog;src:url(data:font/woff2;base64,{{FONT_500I}}) format("woff2");font-weight:500;font-style:italic}
@font-face{font-family:RoundHog;src:url(data:font/woff2;base64,{{FONT_800}}) format("woff2");font-weight:800}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:60px}
body{margin:0;background:#EEEFE9;color:#151515;font:500 19px/1.5 RoundHog,sans-serif}
b,strong,h1,h2,h3,h4,summary{font-weight:800}
p,li,figcaption{text-wrap:pretty}h1,h2,h3{text-wrap:balance}
a{color:#1D4AFF;text-underline-offset:3px}
.wrap{max-width:1160px;margin:0 auto;padding:0 28px}
nav{position:sticky;top:0;z-index:5;background:#151515}
nav .wrap{display:flex;gap:6px;justify-content:flex-end;align-items:center;height:52px}
.btn{font:800 14px RoundHog,sans-serif;background:#EEEFE9;color:#151515;border:0;border-radius:6px;padding:8px 14px;cursor:pointer}
.btn.go{background:#F7A501;border:2px solid #B17816;border-bottom-width:4px;padding:5px 12px}
.btn.dark{background:#151515;color:#EEEFE9}
.slide{padding:64px 0 24px}
section.slide{border-top:2px solid #15151522;margin-top:40px}
h1{font-size:76px;line-height:.98;letter-spacing:-.02em;margin:0 0 14px}
h1 em{font-style:normal;background:#F7A501;padding:0 .12em;border-radius:6px}
h2{font-size:46px;line-height:1.05;letter-spacing:-.015em;margin:0 0 18px}
.lead{font-size:22px;max-width:820px;margin:0 0 16px}
.card{background:#fff;border:2px solid #151515;border-radius:10px;padding:16px 20px;box-shadow:4px 4px 0 #151515}
.note{font-size:17px;max-width:820px;margin:14px 0 0;padding:10px 14px;border-left:4px solid #F7A501;background:#fff8}
details{margin-top:20px;border:2px solid #15151533;border-radius:10px;background:#fff8}
summary{cursor:pointer;padding:12px 16px;font-size:16px;list-style:none}
summary::-webkit-details-marker{display:none}
summary::before{content:"+";display:inline-block;width:20px}
details[open] summary::before{content:"−"}
.det{padding:0 16px 16px}
code{font:15px ui-monospace,Menlo,monospace;background:#1515150F;padding:1px 4px;border-radius:4px}
pre.code{background:#151515;color:#EEEFE9;padding:18px 20px;border-radius:8px;font:14px/1.55 ui-monospace,Menlo,monospace;white-space:pre-wrap;overflow:auto;max-height:560px;margin:10px 0 0}
img.zoom{cursor:zoom-in;transition:transform .15s,box-shadow .15s}
img.zoom:hover{transform:translateY(-3px);box-shadow:0 10px 24px #0003}
footer{padding:40px 0 60px;font-size:14px;opacity:.6}
#lb{position:fixed;inset:0;z-index:20;background:#151515EE;display:none;place-items:center;cursor:zoom-out;padding:4vh 7vw}
#lb.on{display:grid}
#lb img{max-width:100%;max-height:84vh;border-radius:10px;box-shadow:0 30px 80px #000a;border:3px solid #fff;background:#fff}
#lb .cap{display:flex;gap:10px;align-items:center;justify-content:center;color:#EEEFE9;font-size:16px;margin-top:14px}
#lb .pos{font-weight:800;font-size:13px;background:#EEEFE9;color:#151515;border-radius:6px;padding:2px 8px}
#lb button{position:fixed;top:50%;transform:translateY(-50%);width:52px;height:52px;border-radius:26px;border:0;background:#EEEFE9;color:#151515;font:800 24px RoundHog,sans-serif;cursor:pointer}
#lb button:hover{background:#F7A501}
#lb .prev{left:2vw}#lb .next{right:2vw}
#lb.one button,#lb.one .pos{display:none}
#count{display:none;position:fixed;right:18px;bottom:14px;z-index:6;font:800 13px RoundHog,sans-serif;background:#151515;color:#EEEFE9;border-radius:6px;padding:5px 10px}
html.present{scroll-snap-type:y proximity;scroll-padding-top:0}
html.present nav,html.present footer{display:none}
html.present .slide{min-height:100vh;display:flex;flex-direction:column;justify-content:center;scroll-snap-align:start;border-top:0;margin-top:0;padding:40px 0}
html.present #count{display:block}
html.present .wrap{max-width:1280px}
html.present h2{font-size:58px}
@media (max-width:820px){h1{font-size:52px}h2{font-size:34px}}
@media print{nav,#count{display:none}.slide{break-before:page}}
{{EXTRA_CSS}}
</style></head><body>
<nav><div class="wrap"><button class="btn" id="toggle">Expand all</button>
<button class="btn" id="reset" title="Or press R">Reset</button><button class="btn go" id="present" title="Or press P. Arrow keys move, E opens the boxes on a slide, Esc leaves.">Present</button></div></nav>
<div class="wrap">
{{SLIDES}}
</div>
<div id="lb"><button class="prev" aria-label="Previous">←</button><div><img alt=""/><div class="cap"><span class="pos"></span><span class="t"></span>
</div></div><button class="next" aria-label="Next">→</button></div>
<div id="count"></div>
<script>const IMG={{IMG}};
document.querySelectorAll("img[data-k]").forEach(function(i){i.src=IMG[i.dataset.k]});
function setAll(o){document.querySelectorAll("details").forEach(function(d){d.open=o})}
var tg=document.getElementById("toggle");tg.onclick=function(){var o=tg.dataset.o!=="1";setAll(o);tg.dataset.o=o?"1":"0";tg.textContent=o?"Collapse all":"Expand all"};
addEventListener("beforeprint",function(){setAll(true)});
var lb=document.getElementById("lb"),lbi=lb.querySelector("img"),lbt=lb.querySelector(".t"),lbp=lb.querySelector(".pos"),group=[],gi=0;
function show(i){gi=(i+group.length)%group.length;var t=group[gi];lbi.src=t.src;lbt.textContent=t.alt;lbp.textContent=(gi+1)+" / "+group.length}
function openLb(t){group=[].slice.call(t.closest(".slide").querySelectorAll("img.zoom"));lb.classList.toggle("one",group.length<2);show(group.indexOf(t));lb.classList.add("on")}
function closeLb(){lb.classList.remove("on")}
function copyFrom(b){var el=document.getElementById(b.dataset.copy),t=el.innerText,old=b.textContent;
(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){b.textContent="Copied"},function(){var r=document.createRange();r.selectNodeContents(el);var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent="Selected, press Cmd+C"});setTimeout(function(){b.textContent=old},2500)}
function download(b){var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([document.getElementById(b.dataset.download).innerText],{type:"text/markdown"}));a.download=b.dataset.name;a.click()}
document.addEventListener("click",function(e){var t=e.target;
if(t.matches("img.zoom")){e.preventDefault();openLb(t)}
else if(t.matches("[data-copy]"))copyFrom(t);else if(t.matches("[data-download]"))download(t);
else if(t.matches("#lb .prev"))show(gi-1);else if(t.matches("#lb .next"))show(gi+1);else if(lb.contains(t))closeLb()});
var root=document.documentElement,slides=[].slice.call(document.querySelectorAll(".slide")),count=document.getElementById("count");
function cur(){var y=scrollY+innerHeight/3,i=0;slides.forEach(function(s,j){if(s.offsetTop<=y)i=j});return i}
function go(d){var i=Math.max(0,Math.min(slides.length-1,cur()+d));slides[i].scrollIntoView({behavior:"smooth"})}
function present(on){var i=cur();root.classList.toggle("present",on);slides[i].scrollIntoView();
if(on&&root.requestFullscreen&&!document.fullscreenElement)root.requestFullscreen().then(function(){if(navigator.keyboard&&navigator.keyboard.lock)navigator.keyboard.lock(["Escape"]).catch(function(){})}).catch(function(){});
if(!on&&document.fullscreenElement)document.exitFullscreen()}
document.getElementById("present").onclick=function(){present(true)};
history.scrollRestoration="manual";
function reset(){history.replaceState(null,"",location.pathname+location.search);scrollTo(0,0);location.reload()}
document.getElementById("reset").onclick=reset;
document.addEventListener("fullscreenchange",function(){if(document.fullscreenElement)return;if(lb.classList.contains("on"))closeLb();else root.classList.remove("present")});
function tick(){count.textContent=(cur()+1)+" / "+slides.length}addEventListener("scroll",tick,{passive:true});tick();
document.addEventListener("keydown",function(e){
if(lb.classList.contains("on")){
if(e.key==="Escape")closeLb();
else if(["ArrowRight","ArrowDown","PageDown"," "].indexOf(e.key)>-1)show(gi+1);
else if(["ArrowLeft","ArrowUp","PageUp"].indexOf(e.key)>-1)show(gi-1);
else return;
e.preventDefault();return}
if(e.metaKey||e.ctrlKey||e.altKey)return;
if(e.key==="p"){present(!root.classList.contains("present"));return}
if(e.key==="r"){reset();return}
if(e.key==="e"){var ds=[].slice.call(slides[cur()].querySelectorAll("details")),o=!ds.some(function(d){return d.open});ds.forEach(function(d){d.open=o});return}
if(!root.classList.contains("present"))return;
if(["ArrowRight","ArrowDown","PageDown"," "].indexOf(e.key)>-1){e.preventDefault();go(1)}
else if(["ArrowLeft","ArrowUp","PageUp"].indexOf(e.key)>-1){e.preventDefault();go(-1)}
else if(e.key==="Escape")present(false)});
</script></body></html>
```
