export class BaseSerializer {
  async deserialize(_raw) {
    throw new Error('deserialize(raw) must be implemented');
  }

  async serialize(_frame) {
    throw new Error('serialize(frame) must be implemented');
  }
}
