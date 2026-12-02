const { withAndroidManifest } = require("expo/config-plugins");

/** Android blocks http:// unless the app opts in. The local API is plain HTTP. */
module.exports = function withCleartextTraffic(config) {
  return withAndroidManifest(config, (config) => {
    const application = config.modResults.manifest.application?.[0];
    if (application) {
      application.$["android:usesCleartextTraffic"] = "true";
    }
    return config;
  });
};
