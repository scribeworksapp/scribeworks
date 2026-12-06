import { render, screen, within } from '@testing-library/react-native';
import { FinishingSteps, finishingTestIds, type StepState } from './FinishingSteps';

const details = { host: 'scribe.acme.example', name: 'Sam Lee', email: 'sam@acme.example' };

async function draw(states: [StepState, StepState, StepState, StepState]) {
  const [server, signedIn, phoneKey, ready] = states;
  await render(
    <FinishingSteps
      server={server}
      signedIn={signedIn}
      phoneKey={phoneKey}
      ready={ready}
      {...details}
    />,
  );
}

describe('FinishingSteps', () => {
  it('draws the mock-up: two ticks, a spinner, a waiting number', async () => {
    await draw(['done', 'done', 'running', 'waiting']);

    expect(
      within(screen.getByTestId(finishingTestIds.icon('server'))).getByText('✓'),
    ).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(finishingTestIds.icon('signedIn'))).getByText('✓'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId(finishingTestIds.spinner('phoneKey'))).toBeOnTheScreen();
    expect(
      within(screen.getByTestId(finishingTestIds.icon('ready'))).getByText('4'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Server checked')).toBeOnTheScreen();
    expect(screen.getByText('scribe.acme.example is a ScribeWorks server')).toBeOnTheScreen();
    expect(screen.getByText('Signed in as Sam Lee')).toBeOnTheScreen();
    expect(screen.getByText('sam@acme.example · confirmed in the browser')).toBeOnTheScreen();
    expect(screen.getByText("Getting this phone's key")).toBeOnTheScreen();
    expect(screen.getByText('Checks the reply came from scribe.acme.example')).toBeOnTheScreen();
    expect(screen.getByText('Ready')).toBeOnTheScreen();
    expect(screen.getByText('Opens Recordings')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "The key is kept in the phone's secure storage, and only works for this server.",
      ),
    ).toBeOnTheScreen();
  });

  it.each<[StepState, string | null]>([
    ['waiting', '1'],
    ['done', '✓'],
    ['failed', '✕'],
    ['running', null],
  ])('a %s step shows its icon', async (state, glyph) => {
    await draw([state, 'waiting', 'waiting', 'waiting']);

    expect(screen.getByTestId(finishingTestIds.step('server', state))).toBeOnTheScreen();
    const icon = within(screen.getByTestId(finishingTestIds.icon('server')));
    if (glyph) expect(icon.getByText(glyph)).toBeOnTheScreen();
    else expect(screen.getByTestId(finishingTestIds.spinner('server'))).toBeOnTheScreen();
  });

  it('a failed step says so in words as well as the icon', async () => {
    await draw(['done', 'done', 'failed', 'waiting']);

    expect(screen.getByText("Getting this phone's key · Failed")).toBeOnTheScreen();
    expect(
      screen.getByTestId(finishingTestIds.step('phoneKey', 'failed')).props.accessibilityLabel,
    ).toContain('Failed');
  });

  it('reads in general terms without details', async () => {
    await render(
      <FinishingSteps server="running" signedIn="waiting" phoneKey="waiting" ready="waiting" />,
    );

    expect(screen.getByText('this server is a ScribeWorks server')).toBeOnTheScreen();
    expect(screen.getByText('Signed in')).toBeOnTheScreen();
  });

  it.each<[StepState, string]>([
    ['waiting', 'Waiting'],
    ['running', 'Working'],
    ['done', 'Done'],
    ['failed', 'Failed'],
  ])('a %s step is announced with the word %s', async (state, word) => {
    await draw([state, 'waiting', 'waiting', 'waiting']);

    const step = screen.getByTestId(finishingTestIds.step('server', state));
    expect(step.props.accessibilityLabel).toBe(
      `Server checked. ${word}. scribe.acme.example is a ScribeWorks server`,
    );
    expect(within(step).getByTestId(finishingTestIds.icon('server'))).toBeOnTheScreen();
  });
});
