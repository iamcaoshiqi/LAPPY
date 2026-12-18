module.exports = async function selectTheme(page, theme) {
  const choice = `.theme-control [data-theme-choice="${theme}"]`;
  await page.locator(choice).click();
  await page.locator(choice + '[aria-checked=true]').waitFor();
  await page.locator('.theme-control').evaluate(el =>
    Promise.all(el.getAnimations({subtree:true}).map(animation => animation.finished.catch(() => {})))
  );
};
