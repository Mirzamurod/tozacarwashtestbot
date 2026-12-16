/** Foydalanuvchiga ko'rsatiladigan biznes xato (o'zbekcha matn bilan) */
export class DomainError extends Error {
  constructor(public readonly userMessage: string) {
    super(userMessage);
    this.name = 'DomainError';
  }
}
