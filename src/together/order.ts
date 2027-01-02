/**
 * Works on one thing after the other. Packing a world takes longer than writing a short message, but
 * the messages still have to come out in the order in which they went in.
 *
 * Whatever goes wrong with one of them goes to `failed`, and never holds up those behind it.
 */
export function inOrder<Input, Output>(
  work: (input: Input) => Output | Promise<Output>,
  done: (output: Output) => void,
  failed: (error: unknown) => void,
): (input: Input) => void {
  let before = Promise.resolve();
  return (input) => {
    // Both ways are ready at once, so that a failure is never without an owner while it waits.
    const ready = Promise.resolve()
      .then(() => work(input))
      .then(
        (output) => () => {
          done(output);
        },
        (error: unknown) => () => {
          failed(error);
        },
      );
    before = before
      .then(() => ready)
      .then((finish) => {
        finish();
      })
      .catch(failed)
      .catch(() => undefined);
  };
}
