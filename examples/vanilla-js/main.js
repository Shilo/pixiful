// The whole integration: one import, one call. The editor code is only
// downloaded when the button is pressed.
import { editImage } from "@pixeldoll/editor";

const status = document.querySelector("#status");

// The host owns storage. Here: localStorage (a real app would upload).
const img = new Image();
img.id = "avatar";
img.alt = "Avatar";
img.src = localStorage.getItem("avatar") ?? makeStarter();
document.querySelector("#avatar-slot").replaceWith(img);

document.querySelector("#edit").addEventListener("click", async () => {
  const result = await editImage(img.src, { title: "Avatar", saveLabel: "Use this avatar" });
  if (!result) {
    status.textContent = "Edit cancelled.";
    return;
  }
  const dataUrl = await new Promise((resolve) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.readAsDataURL(result.png);
  });
  localStorage.setItem("avatar", dataUrl);
  img.src = dataUrl;
  status.textContent = `Saved ${result.width}×${result.height} avatar.`;
});

function makeStarter() {
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#2f56a8";
  ctx.fillRect(4, 4, 8, 8);
  return c.toDataURL();
}
