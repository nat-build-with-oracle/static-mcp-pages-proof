// Source interface:  { where: string, manifest(), docs(), vectors(), text(relPath) }
// A "soul" is a manifest.json plus the files it names. Where it lives does not matter to the server.
import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';

export class HttpSource {             // GitHub Pages or any static host: GET only
  constructor(manifestUrl) { this.url = manifestUrl; this.where = manifestUrl; }
  async #get(rel) { return JSON.parse(await this.text(rel)); }
  async text(rel) { const u = new URL(rel, this.url); const r = await fetch(u); if (!r.ok) throw new Error(`GET ${u} -> ${r.status}`); return r.text(); }
  manifest() { return this.m ??= this.#get(this.url); }
  async docs() { return this.#get((await this.manifest()).data.docs); }
  async vectors() { return this.#get((await this.manifest()).data.vectors); }
}

export class FileSource {             // a folder on disk: same files, no network
  constructor(manifestPath) { this.path = resolve(manifestPath); this.where = this.path; }
  async #read(rel) { return JSON.parse(await this.text(rel)); }
  text(rel) { return readFile(resolve(dirname(this.path), rel), 'utf8'); }
  manifest() { return this.m ??= this.#read(this.path); }
  async docs() { return this.#read((await this.manifest()).data.docs); }
  async vectors() { return this.#read((await this.manifest()).data.vectors); }
}

export const openSource = s => /^https?:\/\//.test(s) ? new HttpSource(s) : new FileSource(s);
