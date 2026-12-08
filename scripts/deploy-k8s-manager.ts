import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifestPath = 'k8s/k8s-manager-deployment.yaml';
const labNamespacePath = 'k8s/lab-namespace.yaml';
const tag = prompt('Which k8s-manager image tag should be deployed? (e.g. 0.4)')?.trim();

if (!tag || !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,127}$/.test(tag)) {
  console.error('Enter a valid Docker tag, such as 0.4.');
  process.exit(1);
}

const image = `k8s-manager:${tag}`;
const labImage = `cloudterm-lab:${tag}`;
const confirmation = prompt(
  `Build ${image} and ${labImage} and replace the Deployment in kind-kind/cloudterm? [y/N]`,
);
if (!/^y(es)?$/i.test(confirmation?.trim() ?? '')) {
  console.log('Deployment canceled.');
  process.exit(0);
}

type DeploymentContainer = {
  name: string;
  image: string;
  imagePullPolicy?: string;
  env?: { name: string; value?: string }[];
};

const manifest = Bun.YAML.parse(
  await Bun.file(new URL(`../${manifestPath}`, import.meta.url)).text(),
) as {
  spec?: { template?: { spec?: { containers?: DeploymentContainer[] } } };
};
const container = manifest.spec?.template?.spec?.containers?.find(
  (container) => container.name === 'k8s-manager-container',
);
if (!container) {
  console.error(`Missing k8s-manager container in ${manifestPath}.`);
  process.exit(1);
}
container.image = image;
container.imagePullPolicy = 'IfNotPresent';
container.env = [
  ...(container.env ?? []).filter(({ name }) => name !== 'LAB_IMAGE' && name !== 'LAB_RUNTIME'),
  { name: 'LAB_RUNTIME', value: 'kind' },
  { name: 'LAB_IMAGE', value: labImage },
];

function run(command: string[], completed: string, input?: string) {
  console.log(`> ${command.join(' ')}`);
  const result = Bun.spawnSync(command, {
    cwd: root,
    stdin: input === undefined ? 'inherit' : Buffer.from(input),
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (result.exitCode !== 0) process.exit(result.exitCode || 1);
  console.log(completed);
}

const kubectl = ['kubectl', '--context=kind-kind'];
run(
  ['docker', 'build', '-f', 'docker/Dockerfile.k8s-manager', '-t', image, '.'],
  `Built ${image}.`,
);
run(['kind', 'load', 'docker-image', image, '--name', 'kind'], `Loaded ${image} into kind.`);
run(['docker', 'build', '-f', 'docker/Dockerfile.lab', '-t', labImage, 'docker'], `Built ${labImage}.`);
run(['kind', 'load', 'docker-image', labImage, '--name', 'kind'], `Loaded ${labImage} into kind.`);
run([...kubectl, 'apply', '-f', labNamespacePath], 'Applied the lab namespace, pod quota, network policy, and permissions.');
run(
  [...kubectl, '-n', 'cloudterm', 'delete', 'deployment', 'k8s-manager-deployment', '--ignore-not-found'],
  'Cleared the previous Deployment.',
);
run([...kubectl, 'apply', '-f', '-'], 'Applied the Deployment in cloudterm.', JSON.stringify(manifest));
