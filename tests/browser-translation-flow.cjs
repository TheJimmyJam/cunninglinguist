// Run with puppeteer-core 24 + Chrome against the same local server as browser-stage5.
// Use a fresh browser. No sound, auth, clipboard access or live translation calls.
const puppeteer = require('puppeteer-core');
const assert = require('node:assert/strict');
const base = (process.env.CLL_ORIGIN || 'http://127.0.0.1:8775') + '/cunninglinguist/';
const shots = process.env.SHOTS;
async function run() {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, args: ['--mute-audio', '--no-first-run', '--no-default-browser-check']
  });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    await page.setViewport({width:390, height:844, isMobile:true, hasTouch:true});
    const errors = [], calls = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', req => {
      if (req.url() === base + 'api/translate') {
        const data = JSON.parse(req.postData());
        calls.push(data);
        if (['slow_down', 'suspended'].includes(data.text)) {
          return req.respond({status:data.text==='suspended' ? 403 : 429,contentType:'application/json',
            body:JSON.stringify({code:data.text, error:'Generic failure'})});
        }
        return req.respond({status:200,contentType:'application/json',body:JSON.stringify({
          word:'Bom dia!',meaning:'Bonjour !',dir:data.dir,example:'Bom dia, Ana!',exampleEn:'Bonjour, Ana !'
        })});
      }
      if (req.method()==='GET' && req.url().startsWith(base) && !req.url().includes('/api/')) return req.continue();
      return req.abort();
    });
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}});
      Object.defineProperty(window,'speechSynthesis',{value:{speak(){},getVoices:()=>[],cancel(){},addEventListener(){}}});
      HTMLMediaElement.prototype.play=async()=>{};
    });
    const nav = () => page.waitForNavigation({waitUntil:'load'});
    const ready = () => page.waitForFunction(()=>window.cllSync && document.querySelector('#translate-input'));
    const input = () => page.$eval('#translate-input', el=>el.value);
    const click = sel => page.click(sel);
    await page.goto(base);
    await page.waitForFunction(()=>typeof openPicker === 'function');
    await click('#openTranslator');
    assert.equal(await page.$$eval('#src-lang option',els=>els.length),21);
    await page.select('#src-lang','fr');
    assert.equal(await page.$$eval('#tgt-lang option',els=>els.length),20);
    await page.select('#tgt-lang','pt');
    await page.evaluate(()=>localStorage.setItem('cll_lang','en-fr'));
    await Promise.all([nav(),click('#lp-start-btn')]);
    await ready();
    assert.deepEqual(await page.evaluate(()=>[currentLang,currentView,localStorage.getItem('cll_lang')]),['fr-pt','translator','en-fr']);
    await page.type('#translate-input','Bonjour !');
    await click('#translate-btn');
    await page.waitForSelector('#auth-modal[open]');
    assert.equal(await page.$eval('#auth-tab-signin',el=>el.textContent),'Se connecter');
    if (shots) await page.screenshot({path:shots+'/auth-fr.png'});
    await page.keyboard.press('Escape');
    await page.waitForSelector('#auth-modal:not([open])');
    assert.equal(await input(),'Bonjour !');
    await click('.translator-dir button:last-child');
    assert.equal(await input(),'');
    await page.type('#translate-input','Bom dia!');
    await page.evaluate(()=>applySyncedProgress({...state, currentDay:3}));
    assert.equal(await page.evaluate(()=>document.activeElement.id),'translate-input');
    assert.equal(await input(),'Bom dia!');
    await page.evaluate(()=>preserveTranslatorDraft());
    await page.reload();
    await ready();
    assert.equal(await input(),'Bom dia!');
    await click('.translator-dir button:first-child');
    assert.equal(await input(),'Bonjour !');
    await page.evaluate(()=>{
      window.cllSync.getUser=()=>({id:'mock'});
      window.cllSync.getAccessToken=async()=>'local-fixture';
      window.dispatchEvent(new Event('cll-auth-change'));
    });
    await click('#translate-clear');
    await page.evaluate(()=>{
      const input=document.getElementById('translate-input');
      input.value='x'.repeat(201);
      input.dispatchEvent(new Event('input'));
    });
    assert.equal(await page.$eval('#translate-btn',b=>b.disabled),true);
    assert.equal(calls.length,0);
    await click('#translate-clear');
    await page.type('#translate-input','Bonjour !');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#copy-result');
    await click('#copy-result');
    assert.equal(await page.evaluate(()=>window.copied),'Bom dia!');
    await click('#save-card-btn');
    assert.deepEqual(await page.evaluate(()=>[getFrontWord(state.savedVocab[0]),getBackWord(state.savedVocab[0])]),['Bom dia!','Bonjour !']);
    await click('.saved-link');
    assert.equal(await page.$eval('.flashcard .word',el=>el.innerText),'Bom dia!');
    await click('.flashcard');
    assert.equal(await page.$eval('.flashcard .word',el=>el.innerText),'Bonjour !');
    await click('[data-bnav="translator"]');
    await click('.translator-dir button:last-child');
    await click('#translate-btn');
    await page.waitForSelector('.heard-word');
    await click('#copy-result');
    assert.equal(await page.evaluate(()=>window.copied),'Bonjour !');
    assert.deepEqual(calls.map(c=>[c.sourceLang,c.lang,c.dir]),[['fr','pt','to'],['fr','pt','heard']]);
    await page.evaluate(()=>{
      window.cllSync.getAccessToken=()=>new Promise(resolve=>window.resumeToken=resolve);
      doTranslate();
      setTranslatorDir('to');
      window.resumeToken('fixture');
    });
    assert.equal(await input(),'Bonjour !');
    assert.equal(await page.$('.translator-result'),null);
    assert.equal(calls.length,2);
    await page.evaluate(()=>{window.cllSync.getAccessToken=async()=>'local-fixture';});
    for (const [code, expected] of [['slow_down','Slow down a moment.'], ['suspended','This account is paused. Email help@cannoncodeconnect.com.']]) {
      await click('#translate-clear');
      await page.type('#translate-input',code);
      await click('#translate-btn');
      await page.waitForSelector('.translator-error');
      assert.equal(await page.$eval('.translator-error',el=>el.textContent),expected);
      assert.equal(await input(),code);
    }
    await Promise.all([nav(),click('.translator-heading a')]);
    assert.deepEqual(await page.evaluate(()=>['src-lang','tgt-lang'].map(id=>document.getElementById(id).value)),['fr','pt']);
    await page.keyboard.press('Escape');
    await Promise.all([nav(),click('.hero__ctas button')]);
    await page.waitForFunction(()=>typeof currentView !== 'undefined' && currentView === 'today');
    assert.equal(await page.evaluate(()=>currentLang),'en-fr');
    assert.deepEqual(errors,[]);
    console.log('Passed picker, sign-in, draft restore, length limit, copy both ways, saved card, stale request, usage limits, course resume.');
  } finally { await browser.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
