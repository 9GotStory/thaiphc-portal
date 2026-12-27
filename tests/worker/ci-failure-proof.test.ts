// Temporary: proves that CI shows a failing test as failing (#11). Reverted in the next commit.
describe("CI failure proof", () => {
  it("fails on purpose", () => {
    expect("CI").toBe("failing on purpose");
  });
});
