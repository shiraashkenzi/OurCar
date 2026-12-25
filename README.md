# הרכב שלנו — Android
אפליקציה מקומית לניהול נסיעות ותדלוקים של שני שותפים. גרסת Android עוטפת את הממשק שנבדק מראש ב-WebView מקומי. אין צורך בשרת, אינטרנט, חשבון או Firebase. הנתונים נשמרים במכשיר; אין סנכרון בין מכשירים. ניתן לשתף סיכום, לייצא ולייבא גיבוי.

## בנייה
ב-GitHub: Actions → Build OurCar APK → הרצה שהסתיימה בהצלחה → Artifacts → OurCar-APK. חלצו את OurCar.apk מתוך ה-ZIP.
הקובץ חתום בחתימת debug לצורך התקנה פרטית. לפני שדרוג בין בניות שונות חובה לגבות את הנתונים; חתימת debug של runner חדש עשויה להיות שונה, ובמקרה זה אנדרואיד לא יאפשר עדכון בלי הסרה של הגרסה הקודמת. אין להסיר בלי גיבוי.

בדיקה מקומית של הלוגיקה: `node --test tests/*.test.cjs`.
בנייה מקומית עם JDK 17, Gradle 8.9 ו-Android SDK 35: `gradle :app:assembleDebug`.

## העלאה למאגר ריק
בטרמינל של התיקייה שחולצה:
```bash
git init -b main
git add .
git commit -m "Build OurCar Android app"
git remote add origin https://github.com/shiraashkenzi/OurCar.git
git push -u origin main
```
לאחר ה-push, ה-workflow אמור להתחיל אוטומטית. קובץ ה-ZIP הזה הוא קוד המקור ולא APK מתקין. יש להמתין לסיום הבנייה ב-GitHub לפני התקנה.
