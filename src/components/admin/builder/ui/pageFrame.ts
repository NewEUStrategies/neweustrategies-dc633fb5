import { createContext } from "react";

/**
 * Klasa obudowy, w której treść stoi na stronie: `article-body` (wpis i strona) albo `home-body`
 * (strona główna); w nagłówku, stopce i popupie jej nie ma. Od niej zależy wygląd odnośników, więc
 * niosą ją też podgląd widgetu i okno edycji tekstu, które stoją poza kanwą.
 */
export const PageFrame = createContext("");
