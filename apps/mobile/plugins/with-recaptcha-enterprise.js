const { withAppBuildGradle } = require("@expo/config-plugins");

/* Firebase phone sign-up without the browser reCAPTCHA page.
   Builds installed outside Google Play fail Play Integrity ("app not Recognized by Play
   Store"), so Firebase falls back to a reCAPTCHA page in Chrome, which can fail to return to
   the app. With reCAPTCHA Enterprise SMS bot protection enabled for the project
   (phoneEnforcementState ENFORCE + useSmsBotScore), Firebase Auth (Android SDK >= 23.1) gets a
   reCAPTCHA token in-app instead, as long as the reCAPTCHA Enterprise SDK (>= 18.5.1) is in
   the app. This adds that SDK to every build (Play and APK). */
const DEPENDENCY = "implementation 'com.google.android.recaptcha:recaptcha:18.5.1'";

function addRecaptchaDependency(gradle) {
  if (gradle.includes("com.google.android.recaptcha:recaptcha")) return gradle;
  const anchor = /dependencies\s*\{\n/;
  if (!anchor.test(gradle)) throw new Error("with-recaptcha-enterprise: dependencies block not found in app/build.gradle");
  return gradle.replace(anchor, (match) => `${match}    ${DEPENDENCY}\n`);
}

module.exports = function withRecaptchaEnterprise(config) {
  return withAppBuildGradle(config, (mod) => {
    mod.modResults.contents = addRecaptchaDependency(mod.modResults.contents);
    return mod;
  });
};
module.exports.addRecaptchaDependency = addRecaptchaDependency;
