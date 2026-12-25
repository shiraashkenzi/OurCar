// Local mode works immediately without any external service.
// To enable a shared, authenticated Firebase mode: see README_HE.md.
window.CAR_CONFIG = {
  mode: "local", // change to "firebase" AFTER completing Firebase setup
  firebase: {
    apiKey: "",
    authDomain: "",
    projectId: "",
    appId: ""
  },
  yairUid: "",
  yitzchakUid: ""
};
