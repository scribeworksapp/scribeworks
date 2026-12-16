import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coverageProblems, type PhoneDocument } from './openValuesCoverage';
import type { OpenValuesFile } from './openValuesTable';

const contracts = resolve(__dirname, '../../../../contracts');
const real = JSON.parse(
  readFileSync(resolve(contracts, 'openapi-phone.json'), 'utf8'),
) as PhoneDocument;
const file = JSON.parse(
  readFileSync(resolve(contracts, 'app-open-values.json'), 'utf8'),
) as OpenValuesFile;

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema: unknown) => ({ content: { 'application/json': { schema } } });

// A document of its own: a reply with one set of values, and a request with one.
const small: PhoneDocument = {
  paths: {
    '/api/things': {
      get: { responses: { '200': json(ref('ThingView')) } },
      post: {
        requestBody: json(ref('ThingRequest')),
        responses: { '200': json(ref('ThingView')) },
      },
    },
  },
  components: {
    schemas: {
      ThingView: {
        properties: { state: { type: 'string', enum: ['a', 'b'] }, label: { type: 'string' } },
      },
      ThingRequest: { properties: { mode: { type: 'string', enum: ['x', 'y'] } } },
    },
  },
};
const none: OpenValuesFile = { open: {}, closed: {} };

describe('open values coverage', () => {
  it('every set in a reply is open or closed with a reason', () => {
    expect(coverageProblems(real, file)).toEqual([]);
  });

  it('a set that is in neither list is named', () => {
    const [problem, ...rest] = coverageProblems(small, none);
    expect(rest).toEqual([]);
    expect(problem).toContain('ThingView.state');
    expect(problem).toContain('`known`');
    expect(problem).toContain('`open`');
    expect(problem).toContain('`closed`');
  });

  it('a set in either list passes', () => {
    expect(coverageProblems(small, { open: { a: ['ThingView.state'] }, closed: {} })).toEqual([]);
    expect(coverageProblems(small, { open: {}, closed: { 'ThingView.state': 'why' } })).toEqual([]);
  });

  it('a set behind an array or a reference is found', () => {
    const behind: PhoneDocument = {
      ...small,
      components: {
        schemas: {
          ...small.components.schemas,
          ThingView: {
            properties: { many: { type: 'array', items: { enum: ['a'] } }, one: ref('Kind') },
          },
          Kind: { enum: ['k'] },
        },
      },
    };
    expect(coverageProblems(behind, none)).toEqual([
      expect.stringContaining('ThingView.many'),
      expect.stringContaining('ThingView.one'),
    ]);
  });

  it('an entry that a request uses is named', () => {
    const problems = coverageProblems(small, {
      open: { a: ['ThingView.state', 'ThingRequest.mode'] },
      closed: {},
    });
    expect(problems).toEqual([
      'ThingRequest.mode is used by a request, and the app sends its values.',
    ]);
  });

  it('an entry whose property reaches a schema a request uses is named', () => {
    const shared: PhoneDocument = {
      ...small,
      components: {
        schemas: {
          ...small.components.schemas,
          ThingView: {
            properties: { state: ref('Kind'), many: { type: 'array', items: ref('Kind') } },
          },
          ThingRequest: { properties: { mode: ref('Kind') } },
          Kind: { enum: ['k'] },
        },
      },
    };
    expect(
      coverageProblems(shared, { open: { a: ['ThingView.state', 'ThingView.many'] }, closed: {} }),
    ).toEqual([
      'ThingView.state is used by a request, and the app sends its values.',
      'ThingView.many is used by a request, and the app sends its values.',
    ]);
  });

  it('an entry whose schema no reply uses is named', () => {
    const unused: PhoneDocument = {
      ...small,
      components: {
        schemas: {
          ...small.components.schemas,
          Orphan: { properties: { state: { enum: ['a'] } } },
        },
      },
    };
    expect(
      coverageProblems(unused, { open: { a: ['ThingView.state', 'Orphan.state'] }, closed: {} }),
    ).toEqual(['Orphan.state is listed and its schema is not used by any reply.']);
  });

  it('an entry that is not in the document, or has no allowed values, is named', () => {
    const problems = coverageProblems(small, {
      open: { a: ['ThingView.state', 'ThingView.gone', 'ThingView.label'] },
      closed: {},
    });
    expect(problems).toEqual([
      'ThingView.gone is listed and is not in the document.',
      'ThingView.label is listed and has no allowed values in the document.',
    ]);
  });

  it('a closed entry without a reason is named', () => {
    expect(coverageProblems(small, { open: {}, closed: { 'ThingView.state': '  ' } })).toEqual([
      'ThingView.state is closed without a reason.',
    ]);
  });

  it('an entry in both lists is named', () => {
    expect(
      coverageProblems(small, {
        open: { a: ['ThingView.state'] },
        closed: { 'ThingView.state': 'why' },
      }),
    ).toEqual(['ThingView.state is in both lists.']);
  });
});
