export const ERROR_CODES = {
  VALIDATION: { status: 400, message: "Invalid input", messageHi: "दी गई जानकारी सही नहीं है" },
  UNAUTHENTICATED: { status: 401, message: "Please sign in", messageHi: "कृपया साइन इन करें" },
  FORBIDDEN: { status: 403, message: "You do not have permission", messageHi: "आपको इसकी अनुमति नहीं है" },
  NOT_FOUND: { status: 404, message: "Not found", messageHi: "नहीं मिला" },
  CONFLICT: { status: 409, message: "Conflicts with existing data", messageHi: "यह मौजूदा डेटा से टकराता है" },
  ILLEGAL_TRANSITION: { status: 409, message: "That change is not allowed from the current state", messageHi: "मौजूदा स्थिति से यह बदलाव नहीं हो सकता" },
  BLOCKED: { status: 409, message: "This action is blocked", messageHi: "यह कार्रवाई रोक दी गई है" },
  RATE_LIMITED: { status: 429, message: "Too many attempts, try again later", messageHi: "बहुत अधिक प्रयास, कुछ देर बाद फिर कोशिश करें" },
  INTERNAL: { status: 500, message: "Something went wrong", messageHi: "कुछ गड़बड़ हो गई" },
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

export class ApiError extends Error {
  readonly status: number;
  readonly messageHi: string;

  constructor(
    readonly code: ErrorCode,
    message?: string,
    messageHi?: string,
    readonly details?: unknown,
  ) {
    super(message ?? ERROR_CODES[code].message);
    this.status = ERROR_CODES[code].status;
    this.messageHi = messageHi ?? ERROR_CODES[code].messageHi;
  }

  toBody() {
    return {
      error: { code: this.code, message: this.message, messageHi: this.messageHi, details: this.details },
    };
  }
}
