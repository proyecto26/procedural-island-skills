// Until December 29, 2026 the scripts of the page were here. A browser that still has index.html from then finds this file, which gets it the present page.
const key = `renewed ${location.href}`;
if (Date.now() - sessionStorage[key] < 300000) document.getElementById('caption').textContent = 'The living island could not start. Load the page again.';
else { sessionStorage[key] = Date.now(); await fetch('', { cache: 'no-cache' }).catch(() => {}); location.reload(); }
