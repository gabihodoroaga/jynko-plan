// Unit tests for MarkdownPipe, run with `npm run test:unit` (tsc + node:test, no browser).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MarkdownPipe } from './markdown.pipe';

const pipe = new MarkdownPipe();
const render = (md: string) => pipe.transform(md);
const count = (html: string, needle: string) => html.split(needle).length - 1;

test('renders a basic GFM table with header and body cells', () => {
  const html = render('| Name | Qty |\n| --- | --- |\n| apple | 3 |\n| pear | 5 |');
  assert.equal(count(html, '<table'), 1);
  assert.equal(count(html, '<th '), 2);
  assert.equal(count(html, '<td '), 4);
  assert.match(html, />Name<\/th>/);
  assert.match(html, />pear<\/td>/);
});

test('supports tables without outer pipes', () => {
  const html = render('a | b\n--- | ---\n1 | 2');
  assert.equal(count(html, '<table'), 1);
  assert.equal(count(html, '<td '), 2);
});

test('applies column alignment from the delimiter row', () => {
  const html = render('| L | C | R | D |\n|:---|:---:|---:|---|\n| 1 | 2 | 3 | 4 |');
  assert.match(html, /text-left">L<\/th>/);
  assert.match(html, /text-center">C<\/th>/);
  assert.match(html, /text-right">R<\/th>/);
  assert.match(html, /text-right">3<\/td>/);
});

test('honours escaped pipes and pipes inside inline code', () => {
  const html = render('| A | B |\n| - | - |\n| x \\| y | `a|b` |');
  assert.equal(count(html, '<td '), 2);
  assert.match(html, />x \| y<\/td>/);
  assert.match(html, /<code[^>]*>a\|b<\/code>/);
});

test('applies inline formatting inside cells', () => {
  const html = render('| A |\n| --- |\n| **bold** [l](https://example.com) |');
  assert.match(html, /<td[^>]*><strong[^>]*>bold<\/strong>/);
  assert.match(html, /<a href="https:\/\/example\.com"/);
});

test('pads short rows and ignores extra cells', () => {
  const html = render('| A | B | C |\n| - | - | - |\n| 1 |\n| 1 | 2 | 3 | 4 |');
  assert.equal(count(html, '<td '), 6);
  assert.doesNotMatch(html, />4<\/td>/);
});

test('renders a header-only table without tbody', () => {
  const html = render('| A | B |\n| --- | --- |');
  assert.equal(count(html, '<table'), 1);
  assert.doesNotMatch(html, /<tbody>/);
});

test('escapes HTML inside cells', () => {
  const html = render('| A |\n| - |\n| <script>alert(1)</script> |');
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;script&gt;/);
});

test('ends a table at a blank line or a line without pipes', () => {
  const html = render('| A |\n| - |\n| 1 |\nafter\n\n| 2 |');
  assert.equal(count(html, '<td '), 1);
  assert.match(html, /<p[^>]*>after<\/p>/);
  assert.match(html, /<p[^>]*>\| 2 \|<\/p>/);
});

test('ends a table at block-level lines that contain a pipe (review note 2)', () => {
  const html = render(
    '| A | B |\n| - | - |\n| 1 | 2 |\n# Heading | part\n> quote | x\n- item | y\n1. step | z'
  );
  assert.equal(count(html, '<td '), 2);
  assert.match(html, /<h1[^>]*>Heading \| part<\/h1>/);
  assert.match(html, /<blockquote[^>]*>quote \| x<\/blockquote>/);
  assert.match(html, /<span>item \| y<\/span>/);
  assert.match(html, /<span>step \| z<\/span>/);
});

test('ends a table at a fenced code block', () => {
  const html = render('| A |\n| - |\n| 1 |\n```\nx | y\n```');
  assert.equal(count(html, '<td '), 1);
  assert.match(html, /<pre[^>]*><code>x \| y\n<\/code><\/pre>/);
});

test('a single pipe line followed by --- is a paragraph and a rule, not a table (review note 1)', () => {
  const html = render('| foo\n---');
  assert.doesNotMatch(html, /<table/);
  assert.match(html, /<p[^>]*>\| foo<\/p>/);
  assert.match(html, /<hr /);
});

test('header and delimiter column counts must match', () => {
  const html = render('a | b\n| --- |');
  assert.doesNotMatch(html, /<table/);
});

test('does not treat pipes inside fenced code as tables', () => {
  const html = render('```\n| A |\n| - |\n```');
  assert.doesNotMatch(html, /<table/);
});

test('plain lines containing pipes stay paragraphs', () => {
  const html = render('not | a table');
  assert.doesNotMatch(html, /<table/);
  assert.match(html, /<p[^>]*>not \| a table<\/p>/);
});
