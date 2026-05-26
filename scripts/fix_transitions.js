import fs from 'fs';
import path from 'path';

const cssPath = path.join(process.cwd(), 'src/pages/newtab/style.css');
let css = fs.readFileSync(cssPath, 'utf8');

// Replace "transition: all .2s" with "transition: background-color .2s, border-color .2s, color .2s, opacity .2s, transform .2s, box-shadow .2s"
// We need to match different durations, e.g. "all .2s", "all var(--duration-fast)"

css = css.replace(/transition:\s*all\s+([^;]+);/g, (match, p1) => {
    return `transition: background-color ${p1}, border-color ${p1}, color ${p1}, fill ${p1}, opacity ${p1}, transform ${p1}, box-shadow ${p1};`;
});

// Also fix layout property transitions like width/top if they exist, but maybe that's harder with regex. Let's start with 'all'.

fs.writeFileSync(cssPath, css);
console.log('Done replacing transition: all');
