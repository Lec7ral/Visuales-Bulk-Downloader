import Settings from "./components/Settings.js";

function main() {
  // Define Custom Elements
  customElements.define("x-settings", Settings);

  // Instantiate Settings component and add to DOM
  const settings = document.createElement("x-settings");
  document.getElementById("root").appendChild(settings);
}

document.addEventListener("DOMContentLoaded", main);
