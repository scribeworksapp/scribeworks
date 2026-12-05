// Only the screens' file-moving paths use these, and no scenario reaches them.
export const Paths = { document: { uri: 'file:///documents/' } };
export class Directory {
  exists = true;
  create = () => undefined;
}
export class File {
  exists = false;
  uri = '';
  delete = () => undefined;
  move = () => undefined;
}
export const FileMode = {};
