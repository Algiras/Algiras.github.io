// A share page has the preview that social networks read. People go straight to the calculator, with any numbers.
const { href } = document.querySelector('main a');
location.replace(location.hash.length > 1 ? `${href}?${location.hash.slice(1)}` : href);
