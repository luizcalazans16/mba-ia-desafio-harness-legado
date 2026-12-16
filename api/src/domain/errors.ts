// Erro de regra de negócio com o status e o código que a API devolve.
// Mora no domínio para que os serviços não dependam da camada http.
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
