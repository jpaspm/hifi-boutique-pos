# Hardware setup guide

The app prints through the browser's normal print dialog. It sets the exact paper size on every print job (`@page { size: 50mm 25mm }`, `80mm auto` or `A4`). You only need to make sure the **printer driver** has a matching paper size and that Chrome doesn't add margins or scaling. Use **Google Chrome or Microsoft Edge**.

---

## 1. Barcode scanner (USB or Bluetooth)

Any **HID keyboard-wedge** scanner works, for example a Honeywell Voyager, Zebra DS2208, TVS BS-L100, Retsol or a generic 1D/2D scanner. There's no driver to install, because the scanner types like a keyboard.

1. Plug it in (USB) or pair it (Bluetooth, in **HID mode**, not SPP). Open Notepad and scan a tag. You should see the digits followed by a new line.
2. If no new line appears, scan the **"Add Enter / CR suffix"** setup barcode from the scanner's manual. The POS needs Enter after each code.
3. Keyboard layout should be **US English**. If digits come out as symbols, scan the "US keyboard" setup code.
4. Make sure **Code 128** and **EAN-13** are enabled (they're usually on by default).
5. To read the receipt barcode for returns, the scanner must be able to read from paper. Nearly all can. 2D scanners can also read phone screens.

In the app, the scan box on **Billing** stays focused, so scanning a garment tag adds it straight to the cart with a beep. Scans also work in Returns (scan the receipt), Inventory (each scan adds 1 to the inward quantity), Labels and payment (scan a credit-note slip).

> Tablet tip: a Bluetooth scanner in HID mode hides the on-screen keyboard on most tablets. That's expected, and you can tap the field to bring the keyboard back.

---

## 2. Barcode label printer: 50 × 25 mm thermal stickers

Typical printers: **TSC TE244 / TTP-244 Pro, TVS LP 46 Neo / LP 46 Dlite, Zebra ZD220 / GK420t, Honeywell PC42t, Xprinter XP-365B**. Use **direct thermal** labels, or thermal transfer labels with a wax ribbon for tags that need to last.

### A. Install the driver and create the paper size
1. Install the Windows driver from the manufacturer. For TSC and TVS, the **Seagull "BarTender" driver** is the most reliable.
2. Open **Control Panel → Devices and Printers → right-click the label printer → Printing preferences**.
3. **Page Setup / Stock → New:**
   * **1-up roll (one label across):** width **50 mm**, height **25 mm**. Name it `Label 50x25`.
   * **2-up roll (two labels across, about 102 mm wide liner):** width **102 mm** (2 × 50 + 2 mm gap), height **25 mm**. Name it `Label 2up 102x25`.
     *The app works out the page width as columns × width + gaps and shows it under Labels → "Page size sent to the printer".*
4. **Media / Stock type:** "Labels with gaps", with gap height **2–3 mm** (check your roll). Choose direct thermal or thermal transfer to match your stock.
5. **Print speed** 3–4 ips and **darkness** about 8–10. Increase darkness if bars look grey, because scanners need crisp bars.
6. Run the printer's **auto-calibration** (on TSC, hold FEED until it blinks; TVS and Zebra have a calibrate option) so it detects the gap.

### B. Print from Chrome
1. Go to **Barcode Labels**, add items, set copies and press **Print**.
2. In Chrome's print dialog:
   * **Destination:** your label printer
   * **More settings → Paper size:** `Label 50x25` (or your 2-up size)
   * **Margins:** **None**
   * **Scale:** **Default / 100%** (not "Fit to page")
   * **Headers and footers:** **off**
   * **Background graphics:** on
3. Chrome remembers these per printer, so you only need to do this once.

### C. Other sizes
Use the presets in the Labels screen (38 × 25 mm 2-up, 40 × 30, 50 × 38 mm) or type any size. Admins can **Save as default**. Create a matching paper size in the driver.

### Troubleshooting labels
| Symptom | Fix |
|---|---|
| Prints on two labels / drifts | Calibrate gap sensor; confirm the driver paper height matches the label (not label + gap). |
| Barcode cut off on the left | Margins must be **None**, and Scale must be **100%**. |
| Blank labels between tags | The driver paper size is taller than the label. Set it to exactly 25 mm. |
| Scanner can't read the tag | Increase darkness, slow down the print speed, use **Code 128** (Settings → Printing), and keep the scanner 5–15 cm away. |
| 2-up prints only the left label | The driver paper width is set to 50 mm. It must be the full liner width, for example 102 mm. |

---

## 3. Receipt printer: 80 mm (3-inch) thermal

Typical printers: **Epson TM-T82 / TM-T88, TVS RP 3160 Gold / RP 3200 Star, Xprinter XP-Q805, Retsol 80mm, Posiflex**.

1. Install the Windows driver (Epson APD, TVS or Xprinter driver).
2. **Printing preferences → Paper size:** choose **"80 × 297 mm"** / **"Roll paper 80 × 3276 mm"** / **"Receipt"** (the name depends on the driver). The app prints a 72 mm-wide receipt (the printable area of 80 mm paper) and sets `@page` to `80mm auto` so the length follows the content.
3. Turn on **auto-cut** in the driver (Document settings → Paper cut: "Cut at end of document").
4. **Cash drawer:** most drivers have "Open cash drawer: before/after printing". Enable it so the drawer (plugged into the printer's RJ-11 port) opens with each receipt.
5. In Chrome's print dialog, choose the receipt printer, **Margins: None**, **Scale: 100%** and **Headers and footers: off**.

**58 mm (2-inch) printers:** in `client/src/index.css`, change `.receipt { width: 72mm; }` to `48mm`, and in `client/src/components/BillView.jsx` change the receipt `size: '80mm auto'` to `'58mm auto'`.

### A4 tax invoices
Use any office printer. Choose **Paper: A4**, **Margins: Default** (the app already adds 10 mm). Admins can make A4 the default under Settings → Printing → Default bill print.

---

## 4. One-click printing with no dialog (optional, recommended for the counter)

Chrome can skip the print dialog and send straight to the **default printer**:

1. Make the **receipt printer** the Windows default.
2. Create a desktop shortcut:
   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --kiosk-printing --app=http://localhost:4000
   ```
   (Use the shop PC's IP instead of `localhost` on other machines.)
3. Open the POS from this shortcut. Receipts now print instantly using the paper size and margins you last chose for that printer, so do one manual print with the correct settings first.

Because kiosk printing always uses the default printer, print labels from a normal Chrome window, or a second shortcut without `--kiosk-printing`. If you need silent printing to several printers at once, look at **QZ Tray**, a free local print bridge.

---

## 5. Recommended counter setup

| Item | Notes |
|---|---|
| PC / mini-PC | Any i3/Ryzen 3, 8 GB RAM, Windows 10/11 or Ubuntu. It runs the server and the main counter. |
| Display | 1366 × 768 or larger. The billing screen also works in portrait on a 10–11" tablet. |
| Scanner | USB 1D/2D HID with Enter suffix |
| Receipt printer | 80 mm USB/LAN with auto-cutter and cash-drawer port |
| Label printer | 4-inch thermal (TSC TE244 / TVS LP 46) with 50 × 25 mm gap labels |
| UPI | Set your UPI ID in Settings. The app shows a QR code with the amount filled in, and the customer scans it with any UPI app. |
| Network | Tablets and extra counters connect to `http://<shop-pc-ip>:4000` over the shop Wi-Fi. Give the shop PC a fixed IP in the router. |
| Backup | Nightly `pg_dump` to a USB drive or cloud folder (see the Windows steps in the README), or use Supabase's automatic backups. |
