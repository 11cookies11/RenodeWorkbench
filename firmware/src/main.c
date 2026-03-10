#include <stdint.h>

#define RCC_APB2ENR (*(volatile uint32_t *)0x40021018u)
#define RCC_APB1ENR (*(volatile uint32_t *)0x4002101Cu)

#define GPIOA_CRL (*(volatile uint32_t *)0x40010800u)

#define USART2_SR (*(volatile uint32_t *)0x40004400u)
#define USART2_DR (*(volatile uint32_t *)0x40004404u)
#define USART2_BRR (*(volatile uint32_t *)0x40004408u)
#define USART2_CR1 (*(volatile uint32_t *)0x4000440Cu)
#define USART2_CR2 (*(volatile uint32_t *)0x40004410u)
#define USART2_CR3 (*(volatile uint32_t *)0x40004414u)

#define RCC_APB2ENR_AFIOEN (1u << 0)
#define RCC_APB2ENR_IOPAEN (1u << 2)
#define RCC_APB1ENR_USART2EN (1u << 17)

#define USART_SR_TXE (1u << 7)
#define USART_CR1_TE (1u << 3)
#define USART_CR1_UE (1u << 13)

static void delay_cycles(volatile uint32_t cycles)
{
  while (cycles-- > 0u) {
    __asm volatile("nop");
  }
}

static void uart2_write_char(char value)
{
  while ((USART2_SR & USART_SR_TXE) == 0u) {
  }

  USART2_DR = (uint32_t)value;
}

static void uart2_write_string(const char *text)
{
  while (*text != '\0') {
    if (*text == '\n') {
      uart2_write_char('\r');
    }
    uart2_write_char(*text++);
  }
}

static void uart2_init(void)
{
  RCC_APB2ENR |= RCC_APB2ENR_AFIOEN | RCC_APB2ENR_IOPAEN;
  RCC_APB1ENR |= RCC_APB1ENR_USART2EN;

  GPIOA_CRL &= ~((0xFu << 8) | (0xFu << 12));
  GPIOA_CRL |= (0xBu << 8) | (0x4u << 12);

  USART2_CR1 = 0u;
  USART2_CR2 = 0u;
  USART2_CR3 = 0u;

  /* 8 MHz APB1 clock, 9600 baud, 16x oversampling. */
  USART2_BRR = 0x341u;
  USART2_CR1 = USART_CR1_TE | USART_CR1_UE;
}

int main(void)
{
  uint32_t heartbeat = 0u;

  uart2_init();
  uart2_write_string("[BOOT] stm32f103 uart log test ready\n");

  while (1) {
    uart2_write_string("[UART] heartbeat ");

    {
      char digits[10];
      int index = 0;
      uint32_t value = heartbeat++;

      do {
        digits[index++] = (char)('0' + (value % 10u));
        value /= 10u;
      } while (value != 0u);

      while (index-- > 0) {
        uart2_write_char(digits[index]);
      }
    }

    uart2_write_string(": hello from usart2 on renode\n");
    delay_cycles(800000u);
  }
}
