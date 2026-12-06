async function main() {
  const url = 'https://hongguoduanju.com/player/7709065663565794328/7709067584028544024';
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Referer': 'https://hongguoduanju.com/',
    }
  });

  const html = await res.text();
  const scriptMatches = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
  const s17 = scriptMatches[17];
  console.log('Script #17 tag:', s17[0].substring(0, 500));
  const fnArgs = s17[0].match(/data-fn-args="([^"]+)"/);
  if (fnArgs) {
    const decoded = fnArgs[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    console.log('\ndata-fn-args decoded (length ' + decoded.length + '):');
    console.log(decoded.substring(0, 2000));
  } else {
    console.log('No data-fn-args match');
  }
}

main().catch(console.error);
