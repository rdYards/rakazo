// Repins the Kubernetes example to one release for .github/workflows/kubernetes-example-bump.yml.
// Usage: node scripts/release/pin-kubernetes-example.mjs <tag> <commit>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const STABLE_TAG = /^v\d+\.\d+\.\d+$/;
const COMMIT = /^[0-9a-f]{40}$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const PINNED_IMAGE = /(ghcr\.io\/[\w./-]+\/(?:app|computer))@sha256:[0-9a-f]{64}/g;
const PINNED_REVISION = /revision `([0-9a-f]{40})`/;

const MANIFESTS = ["workloads.yaml", "migrate.yaml", "bootstrap.yaml", "config.env.example"].map(
  (name) => `docs/examples/kubernetes/${name}`,
);
const GUIDE = "docs/self-host-kubernetes.md";
const TRANSLATED_GUIDES = ["docs/ko-KR/self-host-kubernetes.md"];

const [tag, revision] = process.argv.slice(2);
if (!STABLE_TAG.test(tag ?? "")) throw new Error("Pass a stable vMAJOR.MINOR.PATCH tag.");
if (!COMMIT.test(revision ?? "")) throw new Error("Pass the tag's full commit id.");

const read = (file) => readFileSync(path.join(repoRoot, file), "utf8");
const write = (file, text) => writeFileSync(path.join(repoRoot, file), text);

const digests = new Map();
function releaseDigest(image) {
  if (!digests.has(image)) {
    const manifest = execFileSync(
      "docker",
      ["buildx", "imagetools", "inspect", `${image}:${tag}`, "--format", "{{json .Manifest}}"],
      { encoding: "utf8" },
    );
    const { digest } = JSON.parse(manifest);
    if (!DIGEST.test(digest ?? "")) throw new Error(`No digest published for ${image}:${tag}.`);
    digests.set(image, digest);
  }
  return digests.get(image);
}

for (const file of MANIFESTS) {
  const text = read(file);
  if (!text.match(PINNED_IMAGE)) throw new Error(`${file} pins no app or computer image.`);
  write(
    file,
    text.replace(PINNED_IMAGE, (_, image) => `${image}@${releaseDigest(image)}`),
  );
}

const previous = PINNED_REVISION.exec(read(GUIDE))?.[1];
if (!previous) throw new Error(`${GUIDE} names no pinned revision.`);
for (const file of [GUIDE, ...TRANSLATED_GUIDES]) {
  const text = read(file);
  if (!text.includes(previous)) throw new Error(`${file} does not name revision ${previous}.`);
  write(file, text.replaceAll(previous, revision));
}
