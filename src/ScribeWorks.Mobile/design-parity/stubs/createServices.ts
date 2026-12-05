// The harness's stand-in for services/createServices: the C6 core fakes, so none of the real (native) services load.
import { createCoreFakeServices } from '../../src/services/coreFakeServices';

export const createServices = createCoreFakeServices;
