// Source of assets/vendor/keychain3d.js: only the parts of three.js and opentype.js
// that the keychain designer uses, in one file. Rebuild it only to update them:
//   npm i three@0.188.0 opentype.js@1.3.4 esbuild   (in a scratch folder, with this file copied in)
//   npx esbuild keychain-vendor.js --bundle --minify --format=esm --legal-comments=eof --outfile=keychain3d.js
export {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, Float32BufferAttribute,
  ShapePath, Shape, Path, ShapeGeometry, ExtrudeGeometry, TorusGeometry,
  MeshPhysicalMaterial, MeshStandardMaterial, DirectionalLight, PMREMGenerator,
  Color, Vector2, Vector3, Quaternion, Box3, NeutralToneMapping, PCFShadowMap, SRGBColorSpace,
} from 'three';
export { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
export { default as opentype } from 'opentype.js';
