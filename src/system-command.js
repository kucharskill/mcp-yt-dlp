import { execa } from 'execa';

export async function checkSystemCommand(command, versionFlag, installHint, signal) {
  try {
    await execa(command, [versionFlag], { cancelSignal: signal, timeout: 10_000, windowsHide: true });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(
      `Could not run ${command} ${versionFlag}. ${installHint}\n${error.shortMessage ?? error.message}`,
      { cause: error },
    );
  }
}
