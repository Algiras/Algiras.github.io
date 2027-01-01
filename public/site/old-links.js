// Links to the earlier site look like "/#/finance". Those pages now live in classic.html.
if (/^#\/./.test(location.hash)) location.replace(`classic.html${location.search}${location.hash}`);
