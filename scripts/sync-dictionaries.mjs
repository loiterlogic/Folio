import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const dictDir = path.join(rootDir, 'Dictionary');
const outFile = path.join(rootDir, 'src', 'data', 'dictionaryData.json');

const SOURCE_FILES = {
  high: '考研英语_高频核心词书.json',
  mid: '考研英语_中频词书.json',
  low: '考研英语_低频超纲词书.json',
  all: '考研英语_总词书.json',
};

const output = {};

for (const [bookId, filename] of Object.entries(SOURCE_FILES)) {
  const filePath = path.join(dictDir, filename);
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (!Array.isArray(raw.words)) {
    throw new Error(`Invalid dictionary format in ${filename}: missing words array`);
  }
  output[bookId] = raw.words.map((entry) => [
    String(entry.word ?? '').trim(),
    String(entry.definition ?? entry.meaning ?? '').trim(),
  ]);
}

fs.writeFileSync(outFile, JSON.stringify(output), 'utf8');
console.log(
  'Synced dictionaries to src/data/dictionaryData.json:',
  Object.fromEntries(Object.entries(output).map(([k, v]) => [k, v.length])),
);
