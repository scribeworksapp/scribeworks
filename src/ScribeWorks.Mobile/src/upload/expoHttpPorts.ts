import { uploadAsync, FileSystemUploadType } from 'expo-file-system/legacy';
import type { HttpPorts } from './httpRecordingsApi';

export const expoHttpPorts: HttpPorts = {
  fetch: (input, init) => fetch(input, init),
  async uploadFile(url, uri, { method, headers }) {
    const result = await uploadAsync(url, uri, {
      httpMethod: method,
      headers,
      uploadType: FileSystemUploadType.BINARY_CONTENT,
    });
    return { status: result.status, body: result.body };
  },
};
